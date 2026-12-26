import {createHash} from 'node:crypto'
import {json,requireThat as check} from './common.mjs'
import {board,reviseTasks} from './workflow.mjs'
import {github,failedLog} from './project-ci.mjs'
import {diagnose,diagnosticLesson,explainPlaces} from './ci-diagnostics.mjs'
import {dependencies} from '../apps/api/src/dependencies.mjs'
import {directory,projectId,readOutput} from '../apps/api/src/artifacts.mjs'
import {checksFile,explain} from '../apps/api/src/acceptance.mjs'
import {heldBack,investigate,loose} from '../apps/api/src/build-trust.mjs'
import {fingerprint,migrationPaths} from '../apps/api/src/sql-evidence.mjs'

const workflow='.github/workflows/delivery-check.yml'
const hooks={before(){},after(){}}
const positive=n=>Number.isSafeInteger(n)&&n>0
export const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex')

// The files that decide whether a build passes, with the acceptance checks also when there are none. Whoever changes them can
// make any delivery pass.
export const baseline=files=>Object.keys(files).filter(name=>/^(ci|\.github)\//.test(name)&&name!=='ci/delivery.json').sort().map(name=>[name,blob(files[name])])

// `repo` lets a first upload check the delivery before the project is linked.
export function snapshot(data,id,task,repo){
  check(projectId(id)&&/^T\d+$/.test(task),'Invalid project or task')
  const project=data.projects.find(p=>p.id===id&&!p.archived)
  const t=data.tasks.find(t=>t.id===task&&t.project===id)
  const target=repo??project?.repo
  check(project&&/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(target),'Link an active GitHub project first')
  directory(['office','memory','private'])
  const state=json('office/memory/private/worker-'+id+'.json')
  const entry=state.items.find(e=>e.id===task)
  check(!['running','stopping'].includes(state.state)&&entry&&t?.status==='waiting'&&
    t.reason==='Review '+entry.folder&&entry.owner===t.owner,'Expected an idle worker and current review folder')
  check(entry.files.length&&!entry.files.some(f=>migrationPaths.includes(f.path)),'Use the dedicated SQL gate for migration 002')
  const inputs=dependencies(data.tasks,state.items)
  check(!inputs.stale(t)&&t.after.every(dep=>data.tasks.some(d=>d.id===dep&&d.status==='done')),'Refresh dependencies first')
  inputs.verify(t)
  const files=entry.files.map((file,i)=>[file.path,blob(readOutput(id,entry,i))])
  if(t.ci?.upload)files.push(['ci/acceptance.json',blob(checksFile(entry.tests))])
  // The check that the Office sent with its own upload. Somebody who uploads by hand brings their own, so the owner decides there.
  if(t.ci?.gate)files.push(...t.ci.gate)
  // Set by the last upload. A run counts only when it carried the same acceptance checks.
  const manifest={project:id,task,digest:fingerprint(entry),...(t.ci?.upload?{checks:t.ci.upload}:{})}
  const slug=target.slice('https://github.com/'.length)
  check(!slug.split('/').some(part=>['.','..'].includes(part)),'Invalid repository')
  return {t,manifest,slug,files,entry,gated:!!t.ci?.gate,sent:state.items.map(e=>e.sent).filter(Boolean)}
}

const reader=(id,entry)=>name=>readOutput(id,entry,entry.files.findIndex(f=>f.path===name))

export function track(id,task){
  return reviseTasks(data=>{
    const {t,manifest,slug}=snapshot(data,id,task)
    check(!t.ci||t.ci.repo===slug,'Repository changed')
    t.ci??={repo:slug,status:'pending'}
    return manifest
  },hooks)
}

export function inspect({manifest,slug,files,gated},runId,get,logs){
  check(positive(runId),'Invalid run ID')
  const base='repos/'+slug
  const repo=get(base)
  const branch=repo.default_branch
  check(repo.full_name===slug&&repo.private===true&&!repo.archived&&/^[\w.-]+$/.test(branch),'Expected an active private repository')
  const url=base+'/actions/runs/'+runId
  const run=get(url)
  const sha=run.head_sha
  check(run.id===runId&&run.repository?.full_name===slug&&run.head_repository?.full_name===slug&&
    run.head_branch===branch&&run.path===workflow&&['push','workflow_dispatch'].includes(run.event)&&
    run.status==='completed'&&['success','failure'].includes(run.conclusion)&&positive(run.run_attempt)&&
    /^[a-f0-9]{40}$/.test(sha),'Unexpected workflow, branch or result')
  const head=()=>get(base+'/git/ref/heads/'+branch).object.sha
  check(head()===sha,'Superseded commit')
  function newest(){
    const list=get(base+'/actions/workflows/delivery-check.yml/runs?head_sha='+sha+'&per_page=100')
    const matches=list.workflow_runs.filter(r=>r.head_sha===sha&&r.head_branch===branch&&r.path===workflow&&
      ['push','workflow_dispatch'].includes(r.event)&&r.repository?.full_name===slug)
    check(list.total_count===list.workflow_runs.length&&matches.length&&Math.max(...matches.map(r=>r.id))===runId,
      'Not the latest workflow run for this revision')
  }
  newest()
  const tree=get(base+'/git/trees/'+sha+'?recursive=1')
  check(!tree.truncated,'Incomplete repository tree')
  const blobs=new Map(tree.tree.filter(x=>x.type==='blob'&&x.mode==='100644').map(x=>[x.path,x.sha]))
  for(const [path,hash] of files)check(blobs.get(path)===hash,'Remote artifact mismatch')
  // A package or script beside the check can change what it does, also when the check itself is the same.
  const known=[...files.map(([path])=>path),'ci/acceptance.json','ci/delivery.json']
  if(gated)check(tree.tree.every(x=>!/(^|\/)node_modules(\/|$)/i.test(x.path)&&(x.type==='tree'||!/^ci\//i.test(x.path)||known.includes(x.path))),'Unknown file beside the check')
  const marker=blobs.get('ci/delivery.json')
  check(/^[a-f0-9]{40}$/.test(marker),'Missing delivery manifest')
  const text=Buffer.from(get(base+'/git/blobs/'+marker).content,'base64').toString('utf8')
  check(blob(text)===marker,'Invalid manifest blob')
  let parsed
  try{parsed=JSON.parse(text)}catch{throw Error('Invalid delivery manifest')}
  check(Object.keys(manifest).every(k=>parsed?.[k]===manifest[k]),'Wrong delivery revision')
  const result=get(url+'/attempts/'+run.run_attempt+'/jobs?per_page=100')
  const jobs=result.jobs.filter(j=>j.name==='verify-delivery')
  check(result.total_count===result.jobs.length&&jobs.length===1,'Ambiguous job list')
  const job=jobs[0]
  const steps=job.steps.filter(s=>s.name==='Verify delivery')
  check(positive(job.id)&&job.head_sha===sha&&job.run_id===runId&&job.conclusion===run.conclusion&&
    steps.length===1&&steps[0].conclusion===run.conclusion,'Missing matching verification step')
  const failure=run.conclusion==='failure'?diagnose(logs(slug,runId,job.id)):null
  newest()
  const latest=get(url)
  check(head()===sha&&latest.run_attempt===run.run_attempt&&latest.conclusion===run.conclusion,'Run changed during analysis')
  return {repo:slug,run:runId,attempt:run.run_attempt,sha,digest:manifest.digest,...(manifest.checks?{checks:manifest.checks}:{}),status:failure?'failed':'passed',failure}
}

// The Office's own check names faults in the delivered files, so they belong to the developer who wrote them.
const written=['page-syntax','code-types','code-lint','package-risk','package-missing'],authored=[...written,'acceptance','page-overflow','page-error','page-empty','page-missing','not-covered','phone-app']
const developers=['frontend-developer','backend-developer','mobile-developer']
// `open` reads one file of the delivery. `hold` is set where nobody asked for this very check: a failure that proves nothing
// about the delivery is then recorded with its diagnosis, and opens no work.
export function recordResult(data,t,next,entry,open=()=>'',hold=false){
  const old=t.ci
  check(old?.repo===next.repo,'Track the delivery before synchronization')
  if(old.run===next.run&&old.attempt===next.attempt){
    check(old.digest===next.digest&&old.status===next.status&&old.sha===next.sha,'Conflicting run evidence')
    return {...old,duplicate:true}
  }
  check(!old.run||next.run>old.run||next.run===old.run&&next.attempt>old.attempt,'Out-of-order run')
  if(old.upload)next.upload=old.upload
  for(const key of ['gate','commit','mixed'])if(old[key])next[key]=old[key]
  const doubt=loose(next)
  let held=heldBack(old)
  t.ci=next
  const f=next.failure
  if(f){
    if(f.checks?.length&&entry?.tests)f.finding=(f.code==='acceptance'?'':f.finding+' ')+explain(entry.tests,f.checks)
    let mine=authored.includes(f.code)
    if(f.places){
      const {own,text}=explainPlaces(f.places,name=>!!entry?.files.some(x=>x.path===name),open)
      delete f.places
      // Another delivery of the same repository can hold the fault. Its maker is not this one.
      if(!own&&written.includes(f.code)){mine=false;f.owner='devops-engineer';f.finding+=' The fault is in a file of another delivery.'}
      // All of them go back together, so one correction can close them all.
      else f.finding=[f.finding,text(f.code),...written.filter(code=>code!==f.code&&text(code)).flatMap(code=>[diagnosticLesson(code).finding,text(code)])].filter(Boolean).join(' ').slice(0,2400)
    }
    if(mine&&developers.includes(t.owner))f.owner=t.owner
    const canRevise=f.owner===t.owner&&['backend-compile','frontend-compile','mobile-build','sql-schema',...(mine?authored:[])].includes(f.code)
    if(canRevise)next.action='rework'
    else{
      next.action='investigate'
      // An upload in between keeps only the code of the last failure.
      const prior=(old.failure?.code??old.resolvedCode)===f.code&&data.tasks.find(row=>row.project===t.project&&row.id===old.followup&&row.owner===f.owner&&row.status!=='done')
      if(prior){
        next.followup=prior.id
        // A result that counts releases the investigation. Any other one leaves it as it was.
        if(!doubt)held=held.filter(id=>id!==prior.id)
        else if(!held.includes(prior.id))next.allowed=prior.id
      }else if(!doubt||!hold)next.followup=investigate(data,t)
    }
  }
  if(next.status==='passed'){
    const code=old.failure?.code??old.resolvedCode
    if(code)next.resolvedCode=code
  }
  if(held.length)next.hold=held
  return next
}

// Discover only. No workflow dispatch, model calls or board edits while waiting.
export async function waitForDelivery(slug,get,pause,current){
  const base='repos/'+slug
  const repo=get(base)
  const branch=repo.default_branch
  check(repo.full_name===slug&&repo.private===true&&!repo.archived&&/^[\w.-]+$/.test(branch)&&
    !['.','..'].includes(branch),'Expected an active private repository')
  const head=()=>get(base+'/git/ref/heads/'+branch).object.sha
  const sha=head()
  check(/^[a-f0-9]{40}$/.test(sha),'Invalid branch head')
  const url=base+'/actions/workflows/delivery-check.yml/runs?head_sha='+sha+'&per_page=100'
  for(let poll=0;poll<60;poll++){
    if(poll)await pause(15000)
    current()
    if(poll)check(head()===sha,'Branch changed. Start a new watch.')
    const list=get(url)
    check(list.total_count===list.workflow_runs.length,'Incomplete workflow history')
    const matches=list.workflow_runs.filter(r=>r.head_sha===sha&&r.head_branch===branch&&r.path===workflow&&
      ['push','workflow_dispatch'].includes(r.event)&&r.repository?.full_name===slug)
    check(matches.every(r=>positive(r.id)),'Invalid workflow ID')
    const latest=matches.sort((a,b)=>b.id-a.id)[0]
    if(!latest)continue
    check(latest.head_repository?.full_name===slug,'Unexpected source repository')
    if(latest.status!=='completed')continue
    check(['success','failure'].includes(latest.conclusion),'No usable conclusion')
    return latest.id
  }
  throw Error('No completed delivery run after 60 checks. No result recorded.')
}

export async function watchCI(id,task,get=url=>github('GET',url),logs=failedLog){
  const input=snapshot(board(),id,task)
  check(input.t.ci?.repo===input.slug,'Run ci-track first')
  const current=()=>check(JSON.stringify(snapshot(board(),id,task))===JSON.stringify(input),'Delivery changed during watch')
  const run=await waitForDelivery(input.slug,get,ms=>new Promise(resolve=>setTimeout(resolve,ms)),current)
  current()
  return syncCI(id,task,run,get,logs)
}

export function syncCI(id,task,run,get=url=>github('GET',url),logs=failedLog){
  const input=snapshot(board(),id,task)
  check(input.t.ci?.repo===input.slug,'Run ci-track first')
  const result=inspect(input,run,get,logs)
  return reviseTasks(data=>{
    const current=snapshot(data,id,task)
    check(JSON.stringify(current)===JSON.stringify(input),'Delivery changed during analysis')
    return recordResult(data,current.t,result,current.entry,reader(id,current.entry))
  },hooks)
}

export async function checkTracked(id,task,folder,read,hold){
  const input=snapshot(board(),id,task)
  check(input.t.reason==='Review '+folder&&input.t.ci?.repo===input.slug,'Refresh tracked delivery')
  const result=await read(input)
  return reviseTasks(data=>{
    const current=snapshot(data,id,task)
    check(JSON.stringify(current)===JSON.stringify(input),'Delivery changed during check')
    return recordResult(data,current.t,result,current.entry,reader(id,current.entry),hold)
  },hooks)
}
