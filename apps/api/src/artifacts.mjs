import { lstatSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { join } from 'node:path'
import { root } from '../../../scripts/common.mjs'
import { credentials } from './chat.mjs'

const device=/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
const ext=/\.(md|markdown|txt|json|js|mjs|ts|tsx|jsx|css|html?|cs|csproj|sql|ps1|py|yml|yaml|xml|sh|scss|http|csv|vue|tsproj)$/i
export function ensure(ok,reason='invalid-output'){
  if(!ok)throw new Error(reason)
}
export function clean(text,sensitive){
  return typeof text==='string' && !sensitive(text) && !credentials.test(text) &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\p{Cs}]|-----BEGIN .*PRIVATE KEY|:\/\/[^/\s]+:[^/\s]+@|(?:password|passwd|api[_-]?key|token|secret|authorization)["']?\s*[:=]|\b\d{7,12}:[\w-]{30,}/iu.test(text)
}
export function projectId(id){
  return typeof id==='string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) && !device.test(id) && id!=='company'
}
function safeName(name){
  return typeof name==='string' && name.length<=120 && ext.test(name) &&
    name.split('/').length<=6 && name.split('/').every(s=>/^[a-zA-Z0-9][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)*$/.test(s) &&
      !device.test(s) && !/^(node_modules|bin|obj|autorun|desktop\.ini|secrets?|credentials|appsettings\.production\.json)$/i.test(s))
}

export function parseFiles(raw,canWrite,sensitive){
  ensure(clean(raw,sensitive),'unsafe')
  const text=raw.trim()
  const fence=text.match(/^```(?:json)?\s*\n([\s\S]+?)\n```$/im)
  let obj
  try{obj=JSON.parse(text)}catch{
    try{obj=JSON.parse(fence?.[1]??'')}catch{
      // A single, explicitly named Markdown document needs no JSON escaping.
      if(/^# [^\n]+\n[\s\S]*\S/.test(text)&&!text.includes('"files"')){
        obj={summary:'Markdown draft. Verify against the acceptance criteria.',files:[{path:'deliverable.md',content:text}]}
      }else ensure(false,'format')
    }
  }
  ensure(obj&&typeof obj==='object'&&!Array.isArray(obj),'format')
  ensure(Array.isArray(obj.files)&&obj.files.length>0&&obj.files.length<=6,'file-count')
  if(obj.summary==null||obj.summary==='')obj.summary='Draft files ready for review.'
  ensure(typeof obj.summary==='string' && obj.summary.trim() && obj.summary.length<=420,'summary')
  const names=new Set()
  for(const item of obj.files){
    ensure(item && safeName(item.path),'path')
    ensure(canWrite||/\.(md|markdown|txt)$/i.test(item.path),'readonly')
    ensure(typeof item.content==='string' && item.content.trim() && item.content.length<=8000,'content')
    ensure(clean(item.content,sensitive)&&clean(item.path,sensitive)&&clean(obj.summary,sensitive),'unsafe')
    const key=item.path.toLowerCase()
    ensure(![...names].some(n=>key===n||key.startsWith(n+'/')||n.startsWith(key+'/')),'duplicate')
    names.add(key)
  }
  return obj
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
  ensure(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=32768,'path')
  const content=readFileSync(dest,'utf8')
  ensure(hash(content)===file.hash,'modified')
  return content
}
