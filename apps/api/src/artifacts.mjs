import { lstatSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { root } from '../../../scripts/common.mjs'
import { credentials } from './credentials.mjs'

const device=/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
const ext=/\.(md|markdown|txt|json|js|mjs|ts|tsx|jsx|css|html?|cs|csproj|sql|ps1|py|yml|yaml|xml|sh|scss|http|csv|vue|tsproj|svg)$/i
export function ensure(ok,reason='invalid-output'){
  if(!ok)throw new Error(reason)
}
export function clean(text,sensitive){
  return typeof text==='string' && !sensitive(text) && !credentials.test(text) &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\p{Cs}]|-----BEGIN .*PRIVATE KEY|:\/\/[^/\s]+:[^/\s]+@|(?:password|passwd|api[_-]?key|token|secret|authorization)["']?\s*[:=]|\b\d{7,12}:[\w-]{30,}/iu.test(text)
}
// Marks that nobody sees, which a page may use between two directions of writing. Reports about a page leave them out.
export const visible=text=>text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\p{Cs}]/gu,'')
export function projectId(id){
  return typeof id==='string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) && !device.test(id) && id!=='company'
}
export function safeName(name){
  return typeof name==='string' && name.length<=120 && ext.test(name) &&
    name.split('/').length<=6 && name.split('/').every(s=>/^[a-zA-Z0-9][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)*$/.test(s) &&
      !device.test(s) && !/^(node_modules|bin|obj|autorun|desktop\.ini|secrets?|credentials|appsettings\.production\.json)$/i.test(s))
}

// The short summary is display metadata. Validate text before shortening it
// so a sensitive suffix cannot be hidden beyond the card's character limit.
export function handoff(value,sensitive){
  const text=typeof value==='string'?value:
    Array.isArray(value)&&value.every(v=>typeof v==='string')?value.join('\n'):''
  ensure(clean(text,sensitive),'unsafe')
  const line=text.replace(/\s+/gu,' ').trim()
  if(!line)return {summary:'Draft files ready for review. Verify changes and test results.'}
  ensure(clean(line,sensitive),'unsafe')
  if(line.length<=420)return {summary:line}
  const brief=line.slice(0,419).replace(/[\uD800-\uDBFF]$/u,'').trimEnd()+'…'
  return {summary:brief,summaryDetail:text.trim()}
}

const report=/\.(md|markdown|txt)$/i
// A test report lists its defects as data, so the orchestrator can return them to the developer.
function defectList(value,sensitive){
  ensure(Array.isArray(value),'format')
  return value.slice(0,8).map(row=>{
    const {task,text}=typeof row==='string'?{text:row}:row??{}
    ensure(typeof text==='string'&&text.trim(),'format')
    ensure(clean(text,sensitive),'unsafe')
    return {...(typeof task==='string'&&/^T\d+$/.test(task)?{task}:{}),text:text.replace(/\s+/gu,' ').trim().slice(0,400).replace(/[\uD800-\uDBFF]$/u,'')}
  })
}

// A workshop file may be a full stylesheet or a script. One text reply stays much smaller.
export const largestFile=262144

export function parseFiles(raw,canWrite,sensitive,testing=false){
  ensure(clean(raw,sensitive),'unsafe')
  const text=raw.trim()
  const fence=text.match(/^```(?:json)?\s*\n([\s\S]+?)\n```$/im)
  // A contract can contain JSON examples. Preserve the enclosing document.
  if(/^# [^\n]+\n[\s\S]*\S/.test(text)&&text.length<=8000){
    return {summary:'Markdown draft. Verify against the acceptance criteria.',files:[{path:'deliverable.md',content:text}]}
  }
  let obj
  try{obj=JSON.parse(text)}catch{
    try{obj=JSON.parse(fence?.[1]??'')}catch{ensure(false,'format')}
  }
  ensure(obj&&typeof obj==='object'&&!Array.isArray(obj),'format')
  ensure(Array.isArray(obj.files)&&obj.files.length>0&&obj.files.length<=6,'file-count')
  let notes=handoff(obj.summary,sensitive)
  // A tester may answer with repaired code next to the report. Only the report is theirs to deliver.
  // An empty defect list would then claim a repair that nobody received, so that reply is refused.
  const reports=testing&&!canWrite?obj.files.filter(f=>report.test(f?.path)):[]
  if(reports.length&&reports.length<obj.files.length&&Array.isArray(obj.defects)&&obj.defects.length){
    const refused=obj.files.filter(f=>!reports.includes(f)).map(f=>f?.path)
    ensure(refused.every(safeName),'path')
    notes={summary:('Report only. Returned code was not kept, so nothing was repaired: '+refused.join(', ')).slice(0,419),summaryDetail:notes.summaryDetail??notes.summary}
    obj.files=reports
  }
  const names=new Set()
  for(const item of obj.files){
    ensure(item && safeName(item.path),'path')
    ensure(canWrite||report.test(item.path),'readonly')
    ensure(typeof item.content==='string' && item.content.trim() && item.content.length<=8000,'content')
    ensure(clean(item.content,sensitive)&&clean(item.path,sensitive),'unsafe')
    const key=item.path.toLowerCase()
    ensure(![...names].some(n=>key===n||key.startsWith(n+'/')||n.startsWith(key+'/')),'duplicate')
    names.add(key)
  }
  return {...notes,...(testing&&obj.defects!==undefined?{defects:defectList(obj.defects,sensitive)}:{}),...(testing&&obj.checks!==undefined?{checks:obj.checks}:{}),files:obj.files}
}

// Never accept a directory from the request, follow a link/junction or replace a file.
export function directory(parts,create=false){
  let current=realpathSync(root)
  for(const part of parts){
    ensure(/^[a-z0-9][a-z0-9._-]*$/i.test(part)&&!device.test(part),'path')
    current=join(current,part)
    if(create)try{mkdirSync(current,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    const st=lstatSync(current)
    ensure(st.isDirectory()&&!st.isSymbolicLink()&&realpathSync(current)===current,'path')
  }
  return current
}
// Deletes a temporary folder of the Office. A program that is still closing may hold a file for a moment, so it is tried
// again. Everybody else works on between the tries, while the retry of `rmSync` stops the whole Office. What cannot be
// deleted stays, and nothing fails because of it.
export async function clearFolder(folder,remove=rm){
  for(const wait of [100,200,400,800,1600,0])try{return await remove(folder,{recursive:true,force:true})}catch{if(wait)await delay(wait)}
}
const hash=content=>createHash('sha256').update(content).digest('hex')

export function saveFiles(id,task,items){
  ensure(projectId(id)&&/^[TP]\d+$/.test(task),'path')
  const folder=['projects',id,'generated',task+'-'+randomUUID()]
  const base=directory(folder.slice(0,-1),true)
  mkdirSync(join(base,folder.at(-1)),{mode:0o700})
  const files=items.map(({path,content})=>{
    ensure(safeName(path),'path')
    const parts=path.split('/')
    const name=parts.pop()
    const parent=directory([...folder,...parts],true)
    writeFileSync(join(parent,name),content,{flag:'wx',mode:0o600,flush:true})
    return {path,hash:hash(content)}
  })
  return {folder:folder.join('/'),files}
}

export function readOutput(id,entry,index){
  ensure(projectId(id)&&/^[TP]\d+$/.test(entry.id),'path')
  const prefix='projects/'+id+'/generated/'+entry.id+'-'
  ensure(entry.folder.startsWith(prefix)&&/^[a-f0-9-]{36}$/.test(entry.folder.slice(prefix.length)),'path')
  const file=entry.files[index]
  ensure(file&&safeName(file.path),'path')
  const parts=file.path.split('/')
  const name=parts.pop()
  const dest=join(directory([...entry.folder.split('/'),...parts]),name)
  const st=lstatSync(dest)
  ensure(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=largestFile,'path')
  const content=readFileSync(dest,'utf8')
  ensure(hash(content)===file.hash,'modified')
  return content
}
