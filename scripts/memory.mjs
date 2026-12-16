import {diagnosticLesson} from './ci-diagnostics.mjs'
import {pathToFileURL} from 'node:url'
import {change,json,requireThat as check} from './common.mjs'
import {board,validate} from './workflow.mjs'
import {team} from './team.mjs'
import {readOutput} from '../apps/api/src/artifacts.mjs'
import {reviewers} from '../apps/api/src/reviews.mjs'
import {day,memoryFile,readRecords,recall,safeSummary} from '../apps/api/src/memory.mjs'
import {digest,gate,fingerprint} from '../apps/api/src/sql-evidence.mjs'

const key=s=>safeSummary(s)&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(s)
const hash=row=>digest(JSON.stringify(row))
const active=(data,id)=>data.projects.find(p=>p.id===id&&!p.archived)
const datePlus=n=>new Date(Date.parse(day())+n*86400000).toISOString().slice(0,10)

export function candidate(project,input,data,staff,asOf=day()){
  check(active(data,project)&&input&&typeof input==='object'&&!Array.isArray(input),'Invalid project or note')
  const {scope,id,role,task,summary,priority,source,expiresOn}=input
  const fields=['scope','id','summary','priority','source','expiresOn']
  if(scope!=='project')fields.push('role')
  if(scope==='task')fields.push('task')
  check(['project','employee','task'].includes(scope)&&Object.keys(input).sort().join()===fields.sort().join(),'Invalid note fields')
  check(key(id)&&id!=='company-boundary'&&key(source)&&safeSummary(summary)&&
    Number.isInteger(priority)&&priority>=0&&priority<=100,'Invalid note or unsafe content')
  const row={id,scope,project,priority,summary,approved:true,
    correction:{source,approvedBy:'owner',approvedOn:asOf,expiresOn,deleteApproval:'pending'}}
  if(scope!=='project'){
    check(key(role)&&staff.get(role)?.active,'Invalid role')
    row.role=role
  }
  if(scope==='task'){
    const t=data.tasks.find(x=>x.project===project&&x.id===task&&x.status!=='done')
    check(t&&(t.owner===role||reviewers(t).includes(role)),'Role is not assigned to an open task')
    row.task=task
  }
  check(recall([row],{project,id:task??'preview'},role??'preview',()=>false,asOf),'Invalid expiry')
  return row
}

function suggest(project,t,repo){
  const entry=json('office/memory/private/worker-'+project+'.json').items.find(e=>e.id===t.id)
  check(entry&&t.status==='done'&&t.result.startsWith('Owner accepted '+entry.folder+' '),'Expected an accepted worker delivery')
  entry.files.forEach((_,i)=>readOutput(project,entry,i))
  if(t.ci?.status==='passed'&&t.ci.digest===fingerprint(entry)&&t.ci.resolvedCode&&
    repo==='https://github.com/'+t.ci.repo){
    const lesson=diagnosticLesson(t.ci.resolvedCode)
    check(lesson,'No reusable diagnostic')
    return {id:'ci-'+t.id,scope:'employee',role:lesson.owner,priority:70,source:t.id,
      expiresOn:datePlus(90),summary:lesson.finding}
  }
  check(entry.recovery?.digest===fingerprint(entry)&&gate(project,entry,repo)?.status==='passed'&&
    entry.recovery.issues.includes('Notification uses State instead of Status'),'No verified notification migration lesson')
  return {id:'schema-'+t.id,scope:'project',priority:80,source:t.id,expiresOn:datePlus(90),
    summary:'For notification migrations, check the current accepted schema first. Baseline 001 uses State and requires RuleId. Preserve its tables on rollback and test repeated migration and restore.'}
}

async function input(){
  check(!process.stdin.isTTY,'Pipe a single reviewed JSON note on stdin')
  let size=0
  const parts=[]
  for await(const part of process.stdin){
    size+=part.length
    check(size<=4096,'Note too large')
    parts.push(part)
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/,''))}
  catch{throw Error('Invalid JSON input')}
}

async function main([cmd,project,arg,revision,...extra]){
  const usage='memory.mjs suggest PROJECT TASK | preview PROJECT | approve PROJECT DIGEST | list PROJECT | withdraw PROJECT ID DIGEST'
  check(!extra.length&&project,usage)
  const file=memoryFile(project)
  const draft=['preview','approve'].includes(cmd)?await input():null
  const data=validate(board())
  const p=active(data,project)
  check(p,'Inactive project')
  const rows=readRecords(project)
  if(cmd==='suggest'&&arg&&!revision){
    const t=data.tasks.find(x=>x.id===arg&&x.project===project)
    check(t,'Unknown task')
    return suggest(project,t,p.repo)
  }
  if(cmd==='list'&&!arg)return rows.filter(r=>r.project===project).map(r=>({
    id:r.id,scope:r.scope,role:r.role,task:r.task,approved:r.approved,expiresOn:r.correction?.expiresOn,digest:hash(r)
  }))
  if(cmd==='withdraw'&&key(arg)&&revision)return change(file,records=>{
    const row=records.find(r=>r.project===project&&r.id===arg)
    check(row?.approved&&hash(row)===revision,'Unknown or stale note')
    row.approved=false
    return {withdrawn:arg}
  })
  check(!revision&&(cmd==='preview'&&!arg||cmd==='approve'&&arg),usage)
  const row=candidate(project,draft,data,team())
  const digest=hash(row)
  if(cmd==='preview')return {proposed:row,digest}
  check(arg===digest,'Preview changed. Review the note again.')
  return change(file,records=>{
    check(!records.some(r=>r.id===row.id),'ID already used. Withdraw obsolete notes and choose a new ID.')
    records.push(row)
    check(records.length<=256&&Buffer.byteLength(JSON.stringify(records,null,2)+'\n')<=262144,'Memory store full')
    return {approved:row.id,digest}
  },[])
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{
    console.error(error instanceof SyntaxError?'Invalid memory store':error.message)
    process.exitCode=1
  })
}
