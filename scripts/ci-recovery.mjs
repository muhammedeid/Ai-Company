import {company,change,json,requireThat as check} from './common.mjs'
import {board,reviseTasks} from './workflow.mjs'
import {snapshot} from './project-ci.mjs'
import {conflicts,repair} from './sql-repair.mjs'
import {digest,fingerprint,journal,gate,migrationPaths} from '../apps/api/src/sql-evidence.mjs'
import {directory,projectId,readOutput,parseFiles,saveFiles} from '../apps/api/src/artifacts.mjs'
import {reviewers} from '../apps/api/src/reviews.mjs'

export function analyze(files,log=''){
  const issues=conflicts(files)
  if(/Column name 'Status' does not exist/i.test(log))issues.unshift('Missing Status column')
  if(issues.length)return {owner:'database-engineer',issues}
  return {owner:'devops-engineer',issues:[/LocalDB|SqlLocalDB/i.test(log)?'Check LocalDB runner':'Inspect failed CI step']}
}

// A retry is a fresh local validation, never another external dispatch.
export function retry(files,used,limit,fix=repair){
  check(Number.isSafeInteger(used)&&used>=0&&Number.isSafeInteger(limit)&&limit>=0&&limit<=2,'Invalid retry budget')
  let current=files
  while(used<limit){
    const next=fix(current)
    check(migrationPaths.every(k=>typeof next[k]==='string')&&migrationPaths.some(k=>next[k]!==current[k]),'No progress')
    current={...current,...Object.fromEntries(migrationPaths.map(k=>[k,next[k]]))}
    used++
    if(!conflicts(current).length)return {files:current,used}
  }
  throw Error('Retry limit reached')
}

function inputKey(data,t,ci){
  return digest(JSON.stringify([data.projects.find(p=>p.id===t.project),t,
    t.after.map(id=>data.tasks.find(p=>p.id===id)),ci]))
}

function addInvestigation(data,t,report){
  const title='Investigate '+t.id+' CI run '+report.run
  const existing=data.tasks.find(x=>x.project===t.project&&x.title===title)
  if(existing)return existing.id
  const id='T'+String(1+Math.max(0,...data.tasks.filter(x=>/^T\d+$/.test(x.id)).map(x=>Number(x.id.slice(1))))).padStart(3,'0')
  data.tasks.push({id,project:t.project,title,owner:report.owner,status:'todo',after:[...t.after]})
  return id
}

// The worker receipt commits first. Finish an interrupted board write only
// when its original dependency graph and CI evidence still match.
function resume(id,task,record){
  const item=json(record).items.find(x=>x.id===task)
  const report=item?.recovery
  if(!report?.inputKey)return
  const data=board()
  const t=data.tasks.find(x=>x.id===task&&x.project===id)
  if(!t||t.status!=='waiting'||inputKey(data,t,json(journal(id,item)))!==report.inputKey)return
  return reviseTasks(current=>{
    const target=current.tasks.find(x=>x.id===task&&x.project===id)
    const worker=json(record)
    check(target&&inputKey(current,target,json(journal(id,item)))===report.inputKey&&
      !['running','stopping'].includes(worker.state)&&
      JSON.stringify(worker.items.find(x=>x.id===task))===JSON.stringify(item),'Stale recovery')
    item.files.forEach((_,i)=>readOutput(id,item,i))
    if(report.folder){
      check(item.folder===report.folder&&fingerprint(item)===report.digest&&
        target.reason==='Review '+report.previous&&!item.votes.length,'Unexpected repair')
      target.reason='Review '+item.folder
    }else{
      check(report.owner==='devops-engineer'||report.owner==='database-engineer','Invalid role')
      const followup=addInvestigation(current,target,report)
      if(followup!==report.followup)change(record,state=>{
        const live=state.items.find(x=>x.id===task)
        check(JSON.stringify(live)===JSON.stringify(item),'Changed receipt')
        live.recovery.followup=report.followup=followup
      })
    }
    return {...report,resumed:true}
  },{before(){},after(){}})
}

export function recover(id,task){
  check(projectId(id)&&/^T\d+$/.test(task),'Invalid project or task')
  directory(['office','memory','private'])
  const record='office/memory/private/worker-'+id+'.json'
  const resumed=resume(id,task,record)
  if(resumed)return resumed
  const {entry,project,files}=snapshot(id,task,true)
  const ci=json(journal(id,entry))
  check(gate(id,entry,project.repo)?.status==='failed'&&ci.result==='failed'&&ci.baseline==='verified'&&Number.isSafeInteger(ci.run)&&ci.run>0,'No matching failed baseline run')
  const analysis=analyze(files)
  if(ci.failure){
    analysis.issues.unshift(ci.failure)
    if(ci.failure==="sql-schema")analysis.owner="database-engineer"
  }
  const report={task,run:ci.run,...analysis}
  let result
  try{
    if(analysis.owner===entry.owner){
      report.attempts=entry.ciRetries??0
      result=retry(files,report.attempts,company().maxRetries,input=>{report.attempts++;return repair(input)})
    }
  }catch(e){report.blocked=e.message}
  return reviseTasks(data=>{
    const t=data.tasks.find(t=>t.id===task&&t.project===id)
    check(t?.status==='waiting'&&t.reason==='Review '+entry.folder,'Task changed')
    check(!data.projects.find(p=>p.id===id).archived,'Archived project')
    report.inputKey=inputKey(data,t,ci)
    return change(record,state=>{
      const item=state.items.find(x=>x.id===task)
      check(!['running','stopping'].includes(state.state)&&JSON.stringify(item)===JSON.stringify(entry)&&
        JSON.stringify(json(journal(id,entry)))===JSON.stringify(ci),'Stale recovery')
      check(item.recovery?.run!==ci.run,'Already analyzed')
      if(report.attempts!==undefined)item.ciRetries=report.attempts
      if(!result){
        report.followup=addInvestigation(data,t,report)
      }else{
        const summary='Reconciled 002 with accepted 001. Static checks passed. SQL execution and independent review pending.'
        const output=parseFiles(JSON.stringify({summary,files:migrationPaths.map(path=>({path,content:result.files[path]}))}),true,()=>false)
        const saved=saveFiles(id,task,output.files)
        report.previous=entry.folder
        report.reviewers=reviewers(t)
        report.folder=saved.folder
        Object.assign(item,saved,{summary,provider:'local-repair',at:Date.now(),votes:[],signature:'',ciRetries:result.used})
        delete item.summaryDetail
        t.reason='Review '+saved.folder
        report.digest=fingerprint(item)
      }
      item.recovery=report
      return report
    })
  },{before(){},after(){}})
}
