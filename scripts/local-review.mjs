import {lstatSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as equal} from 'node:util'
import {change,path,requireThat as guard} from './common.mjs'
import {board,reviseTasks} from './workflow.mjs'
import {dependencies} from '../apps/api/src/dependencies.mjs'
import {fingerprint} from '../apps/api/src/sql-evidence.mjs'
import {clean,projectId,readOutput,saveFiles} from '../apps/api/src/artifacts.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
function read(file,max){
  const stat=lstatSync(file)
  guard(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size<=max,'Invalid review file')
  return readFileSync(file,'utf8')
}
function directory(base,part){
  guard(/^[a-z0-9_][a-z0-9._-]*$/i.test(part),'Invalid path')
  const value=join(base,part),stat=lstatSync(value)
  guard(stat.isDirectory()&&!stat.isSymbolicLink(),'Invalid directory')
  return value
}
function checkQaReport(folder,report,files,original){
  const raw=read(join(folder,'report.json'),2097152)
  guard(hash(raw)===report.qa.reportHash,'QA report mismatch')
  const result=JSON.parse(raw)
  const tests=result.testResults.flatMap(s=>s.assertionResults)
  guard(result.success===true&&tests.length>0&&tests.length===report.qa.passed&&
    tests.every(t=>t.status==='passed')&&new Set(tests.map(t=>t.fullName||t.title)).size===tests.length,
    'Invalid QA results')
  guard(files.filter(f=>original.has(f.path)).length===original.size,'Missing original')
  const added=files.filter(f=>!original.has(f.path))
  guard(added.length===3&&added.some(f=>f.path==='docs/component-results.md')&&
    added.some(f=>/^frontend\/src\/[A-Za-z0-9_-]+\.test\.[jt]sx$/.test(f.path))&&
    added.some(f=>/^frontend\/src\/fixtures\/[A-Za-z0-9_-]+\.json$/.test(f.path)),'Invalid QA supplement')
  const note=added.find(f=>f.path==='docs/component-results.md').content
  const lines=note.split(/\r?\n/)
  guard(lines.includes('Source revision prefix '+report.sourceRevision)&&
    lines.includes('Vitest report prefix '+report.qa.reportHash.slice(0,16)),'Unlinked QA note')
  JSON.parse(added.find(f=>f.path.endsWith('.json')).content)
}
export function inspectRevision(folder,expected,entry,original){
  const report=JSON.parse(read(join(folder,'evidence.json'),65536))
  guard(report.task===entry.id&&report.sourceRevision===fingerprint(entry).slice(0,16),'Stale review')
  const qa=report.kind==='component-evidence'
  guard(Array.isArray(report.files)&&report.files.length===entry.files.length+(qa?3:0),'File count changed')
  if(qa)guard(report.qa?.revision===fingerprint(entry)&&entry.files.length<=9,'Invalid QA source')
  const seen=new Set(),changed=[]
  const files=report.files.map(row=>{
    const name=row.path
    const key=name.toLowerCase()
    guard(!seen.has(key)&&(original.has(name)?hash(original.get(name))===row.before:qa&&row.before===null),'Original mismatch')
    seen.add(key)
    const parts=name.split('/'),leaf=parts.pop()
    guard(/^[a-z0-9_][a-z0-9._-]*$/i.test(leaf),'Invalid filename')
    const file=join(parts.reduce(directory,directory(folder,'candidate')),leaf)
    const content=read(file,32768)
    guard(hash(content)===row.after,'Candidate changed')
    if(content!==original.get(name)){
      guard((qa?!original.has(name):/\.(jsx?|tsx?|css)$/i.test(name))&&content.trim()&&content.length<=8000&&clean(content,
        text=>[process.env.AI_COMPANY_TOKEN,process.env.WRAPPER_API_KEY].some(key=>key&&text.includes(key))),'Invalid frontend change')
      changed.push(name)
    }
    return {path:name,content}
  })
  const manifest=files.map(f=>[f.path,hash(f.content)])
  const digest=hash(JSON.stringify(qa?[manifest,report.qa.revision,report.qa.reportHash,report.qa.passed,report.chrome?.candidate?.checks]:manifest))
  guard(expected===digest&&report.candidateId===digest,'Digest mismatch')
  guard(changed.length>=1&&changed.length<=3,'Expected one to three edits')
  const tests=report.chrome?.candidate
  guard(report.chrome?.rev===report.sourceRevision&&Number.isSafeInteger(tests?.checks)&&tests.checks>0&&
    !tests.error&&Array.isArray(tests.failed)&&tests.failed.length===0,'Missing reported checks')
  if(qa)checkQaReport(folder,report,files,original)
  return {files,changed,checks:tests.checks,componentTests:qa?report.qa.passed:undefined}
}

// Local changes remain unapproved. Reported counts are not CI evidence.
export function localReview(id,taskId,pack,digest,mode){
  guard(projectId(id)&&/^T\d+$/.test(taskId)&&/^[a-f0-9]{64}$/.test(digest),'Invalid review identity')
  guard(mode==='preview'||mode==='apply','Choose preview or apply')
  const folder=directory(path('.local'),pack)
  const file='office/memory/private/worker-'+id+'.json'
  const state=JSON.parse(read(path(file),16777216))
  const data=board(),task=data.tasks.find(t=>t.project===id&&t.id===taskId)
  const entry=state.items.find(e=>e.id===taskId)
  guard(data.projects.some(p=>p.id===id&&!p.archived)&&task?.status==='waiting'&&!task.ci&&entry&&
    task.owner==='frontend-developer'&&entry.owner===task.owner&&task.reason==='Review '+entry.folder,'Not a current waiting frontend draft')
  guard(['complete','idle'].includes(state.state)&&!state.current&&!state.queue?.length,'Wait for an idle worker')
  const inputs=dependencies(data.tasks.filter(t=>t.project===id),state.items)
  guard(!inputs.stale(task),'Dependencies changed')
  inputs.verify(task)
  const original=new Map(entry.files.map((f,i)=>[f.path,readOutput(id,entry,i)]))
  const candidate=inspectRevision(folder,digest,entry,original)
  const result={task:taskId,mode,digest,changed:candidate.changed,reportedChecks:candidate.checks,componentTests:candidate.componentTests}
  if(mode==='preview')return result
  const saved=saveFiles(id,taskId,candidate.files)
  const next=structuredClone(state),item=next.items.find(e=>e.id===taskId)
  delete item.policy
  delete item.summaryDetail
  Object.assign(item,saved,{provider:'local',at:Date.now(),votes:[],signature:'',
    localRevision:{digest,previous:entry.folder},summary:'Local frontend correction. Fresh code and QA review required. No CI or acceptance implied.'})
  if(candidate.componentTests)item.summary='Local QA supplement. Original files unchanged. See docs/component-results.md. Fresh review required.'
  let written=false
  try{
    reviseTasks(current=>{
      guard(equal(current,data),'Board changed')
      inputs.verify(task)
      entry.files.forEach((_,i)=>readOutput(id,entry,i))
      item.files.forEach((_,i)=>readOutput(id,item,i))
      current.tasks.find(t=>t.id===taskId&&t.project===id).reason='Review '+saved.folder
    },{before(){},after(){
      change(file,live=>{
        guard(equal(live,state),'Worker changed')
        live.items=next.items
      })
      written=true
    }})
  }catch(error){
    if(written)change(file,live=>{
      guard(equal(live,next),'Worker changed during rollback. Inspect before continuing.')
      live.items=state.items
    })
    throw error
  }
  const persisted=JSON.parse(read(path(file),16777216))
  const current=persisted.items.find(e=>e.id===taskId)
  const updated=board().tasks.find(t=>t.project===id&&t.id===taskId)
  guard(equal(current,item)&&updated?.status==='waiting'&&updated.reason==='Review '+saved.folder,
    'Revision written but state changed. Inspect before continuing.')
  entry.files.forEach((_,i)=>readOutput(id,entry,i))
  current.files.forEach((_,i)=>guard(readOutput(id,current,i)===candidate.files[i].content,'Saved file mismatch'))
  return {...result,revision:fingerprint(item),previous:entry.folder,folder:saved.folder,status:'waiting',
    votes:current.votes.length,extensionAttempts:current.extensionAttempts,verified:true}
}
