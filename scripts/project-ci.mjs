import {diagnose} from './ci-diagnostics.mjs'
import {dependencies} from '../apps/api/src/dependencies.mjs'
import {conflicts,verifier} from './sql-repair.mjs'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,lstatSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {change,json,path,read,requireThat as check} from './common.mjs'
import {board,reviseTasks} from './workflow.mjs'
import {clean,directory,projectId,readOutput} from '../apps/api/src/artifacts.mjs'
import {reviewState} from '../apps/api/src/reviews.mjs'
import {gate,digest,fingerprint,journal,migration,migrationPaths} from '../apps/api/src/sql-evidence.mjs'

const blobId=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex')
const workflow='.github/workflows/database-check.yml'
const tag=value=>'"'+digest(JSON.stringify(value))+'"'
const safe=text=>clean(text,()=>false)
const hooks={before(){},after(){}}

const installed=String.raw`C:\Program Files\GitHub CLI\gh.exe`
const gh=process.platform==='win32'&&existsSync(installed)?installed:'gh'

export function github(method,url,data){
  const args=['api','--hostname','github.com','-X',method,url]
  if(data)args.push('--input','-')
  const result=spawnSync(gh,args,{encoding:'utf8',input:data?JSON.stringify(data):undefined,
    timeout:60000,windowsHide:true,maxBuffer:8*1024*1024})
  check(!result.error,'GitHub CLI unavailable. Install gh, sign in, then retry.')
  if(result.status!==0){
    if(method==='GET'&&/^repos\/[^/]+\/[^/]+$/.test(url)&&/HTTP 404/.test(result.stderr))return null
    throw Error('GitHub request failed for '+url+'. Check gh auth status, Actions access and workflow scope.')
  }
  return JSON.parse(result.stdout)
}

export function snapshot(id,task,baseline){
  check(projectId(id)&&/^T\d+$/.test(task),'Expected a project ID and task ID.')
  directory(['office','memory','private'])
  const data=board()
  const project=data.projects.find(p=>p.id===id&&!p.archived)
  const t=data.tasks.find(t=>t.project===id&&t.id===task)
  const record=json('office/memory/private/worker-'+id+'.json')
  const entry=record.items.find(e=>e.id===task)
  check(project&&entry&&t?.status==='waiting'&&t.reason==='Review '+entry.folder,'Expected a current delivery awaiting review.')
  check(migration(entry)&&entry.files.length===4,'Only the four migration 002 delivery files are supported.')
  const review=reviewState(t,entry,tag)
  check(!review.pending.length&&!review.changes&&t.owner===entry.owner,'Both reviewers must approve this version first.')
  const inputs=dependencies(data.tasks,record.items)
  check(!inputs.stale(t),"Stale dependencies. Request rework and fresh reviews.")
  inputs.verify(t)
  const files={}
  for(const name of migrationPaths){
    const value=readOutput(id,entry,entry.files.findIndex(f=>f.path===name))
    check(safe(value),'Unsafe content in '+name)
    files[name]=value
  }
  if(baseline){
    directory(['projects',id,'db'])
    const file=path('projects/'+id+'/db/001.sql')
    const st=lstatSync(file)
    check(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=200000,'Check the approved baseline file.')
    const sql=readFileSync(file,'utf8')
    check(sql.trim()&&safe(sql),'Empty or unsafe baseline.')
    check(sql.replace(/\r/g,'').trim()!==read('scripts/sql-gate/fixture/db/001.sql').trim(),'Use the project baseline, not the smoke fixture.')
    const sources=[]
    for(const dep of t.after){
      const parent=data.tasks.find(x=>x.project===id&&x.id===dep)
      const receipt=record.items.find(e=>e.id===dep)
      check(parent?.status==='done'&&receipt&&parent.result.startsWith('Owner accepted '+receipt.folder+' '),'Missing accepted parent')
      receipt.files.forEach((f,i)=>{
        const content=readOutput(id,receipt,i)
        check(safe(content),'Unsafe dependency')
        if(/^db\/001(?:_init)?\.sql$/i.test(f.path))sources.push(content)
      })
    }
    check(!t.after.length||sources.length===1&&sources[0].replaceAll('\r\n','\n').trim()===sql.replaceAll('\r\n','\n').trim(),'Baseline differs from accepted dependency')
    files['db/001.sql']=sql
  }else files['db/001.sql']=read('scripts/sql-gate/fixture/db/001.sql')
  files['ci/verify.ps1']=verifier(read('scripts/sql-gate/verify.ps1'))
  files[workflow]=read('scripts/sql-gate/database-check.yml')
  files['ci/delivery.json']=JSON.stringify({task,project:id,digest:fingerprint(entry),
    baseline:baseline?'owner-provided':'synthetic smoke only',
    blobs:Object.fromEntries(Object.entries(files).map(([name,text])=>[name,blobId(text)]))},null,2)+'\n'
  return {entry,project,files}
}

export function publish(api,owner,id,files){
  check(/^[a-z\d-]+$/i.test(owner)&&projectId(id),'Invalid repository name.')
  const slug=owner+'/'+id
  const base='repos/'+slug
  let repo=api('GET',base)
  if(!repo)repo=api('POST','user/repos',{name:id,auto_init:true,private:true})
  check(repo?.private===true&&repo.full_name===slug&&!repo.archived,'Expected an active private repository under the signed-in account.')
  const branch=repo.default_branch
  check(/^[\w.-]+$/.test(branch),'Unsupported default branch.')
  const head=api('GET',base+'/git/ref/heads/'+branch).object.sha
  const parent=api('GET',base+'/git/commits/'+head)
  const previous=api('GET',base+'/git/trees/'+parent.tree.sha+'?recursive=1')
  check(!previous.truncated,'Cannot inspect repository contents.')
  const marker=previous.tree.find(e=>e.path==='ci/delivery.json')
  if(marker){
    const old=JSON.parse(Buffer.from(api('GET',base+'/git/blobs/'+marker.sha).content,'base64').toString())
    check(old.project===id&&old.task===JSON.parse(files['ci/delivery.json']).task,'Different project or task already linked.')
    for(const name of Object.keys(files)){
      if(name==='ci/delivery.json')continue
      const item=previous.tree.find(e=>e.path===name)
      check(item?.mode==='100644'&&item.sha===old.blobs?.[name],'Remote file changed. Reconcile '+name+' before publishing.')
    }
    check(!(old.baseline==='owner-provided'&&JSON.parse(files['ci/delivery.json']).baseline!=='owner-provided'),'Use --baseline to preserve the real migration.')
  }else check(previous.tree.every(e=>e.path==='README.md'),'Refusing to replace files in an unrelated repository.')
  const tree=api('POST',base+'/git/trees',{base_tree:parent.tree.sha,
    tree:Object.entries(files).map(([path,content])=>({path,mode:'100644',type:'blob',content}))})
  let sha=head
  if(tree.sha!==parent.tree.sha){
    sha=api('POST',base+'/git/commits',{tree:tree.sha,parents:[head],message:'Verify reviewed SQL migration and recovery'}).sha
    api('PATCH',base+'/git/refs/heads/'+branch,{sha,force:false})
  }
  return {slug,branch,sha}
}

export function classifyLog(log){return diagnose(log).code}

export function failedLog(slug,run,job,execute=spawnSync){
  check(/^[\w-]+\/[\w.-]+$/.test(slug)&&Number.isSafeInteger(run)&&run>0&&Number.isSafeInteger(job)&&job>0,'Invalid job')
  // Both reads refer to the failed job selected by outcome. Never rerun a workflow.
  const sources=[
    ['api','--hostname','github.com','repos/'+slug+'/actions/jobs/'+job+'/logs'],
    ['run','view',String(run),'--repo','github.com/'+slug,'--job',String(job),'--log-failed']
  ]
  for(const args of sources){
    const r=execute(gh,args,{encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:2*1024*1024,shell:false})
    if(!r.error&&r.status===0&&r.stdout?.trim())return r.stdout
  }
  return null
}

function failureCode(slug,run,job){
  const log=failedLog(slug,run,job)
  return log===null?'logs-unavailable':classifyLog(log)
}

function dispatch(id,task){
  const recovery=spawnSync(process.execPath,[path('scripts/board.mjs'),'recover',id,task],{stdio:'inherit',windowsHide:true})
  check(recovery.status===0,'Recovery paused. Inspect the board.')
}

export function outcome(api,{slug,branch,sha},diagnose){
  const base='repos/'+slug+'/actions'
  const runs=api('GET',base+'/workflows/database-check.yml/runs?head_sha='+sha+'&per_page=20')
  const run=runs.workflow_runs.find(r=>r.head_sha===sha&&r.head_branch===branch&&r.path===workflow&&
    ['push','workflow_dispatch'].includes(r.event)&&r.repository.full_name===slug)
  if(!run||run.status!=='completed')return {result:'pending',run:run?.id??null}
  const jobs=api('GET',base+'/runs/'+run.id+'/jobs').jobs
  const passed=run.conclusion==='success'&&jobs.some(j=>j.name==='verify-migration'&&j.head_sha===sha&&
    j.conclusion==='success'&&j.steps.some(s=>s.name==='Run isolated migration and recovery checks'&&s.conclusion==='success'))
  const failed=jobs.find(j=>j.name==='verify-migration'&&j.head_sha===sha&&j.conclusion==='failure'&&Number.isSafeInteger(j.id))
  if(!passed&&failed&&diagnose)return {result:'failed',run:run.id,failure:diagnose(slug,run.id,failed.id)}
  return {result:passed?'success':'failed',run:run.id}
}

async function main(){
  const [id,task,...flags]=process.argv.slice(2)
  check(flags.every(f=>['--publish','--baseline'].includes(f)),'Unknown option.')
  const baseline=flags.includes('--baseline')
  const {entry,project,files}=snapshot(id,task,baseline)
  const issues=conflicts(files)
  if(issues.length&&baseline&&gate(id,entry,project.repo)?.status==='failed')dispatch(id,task)
  check(!issues.length,issues.join(' | '))
  console.log(baseline?'Owner-provided 001':'Smoke only: synthetic Project.Id INT',Object.keys(files))
  if(!flags.includes('--publish'))return
  const owner=github('GET','user').login
  if(id==='devops-build-monitor')check(owner.toLowerCase()==='muhammedeid','Sign in to the expected GitHub account.')
  const repo='https://github.com/'+owner+'/'+id
  check(!project.repo||project.repo===repo,'The project is already linked elsewhere.')
  const target=publish(github,owner,id,files)
  const file=journal(id,entry)
  const save=status=>change(file,data=>Object.assign(data,{failure:null,...status,repo,sha:target.sha,
    digest:fingerprint(entry),baseline:baseline?'verified':'synthetic'}),{})
  save({result:'pending',run:null})
  reviseTasks(data=>{
    const current=data.projects.find(p=>p.id===id&&!p.archived)
    check(current&&(!current.repo||current.repo===repo),'Project link changed.')
    current.repo=repo
  },hooks)
  console.log(repo+'/commit/'+target.sha)
  for(let i=0;i<60;i++){
    await delay(10000)
    const result=outcome(github,target,failureCode)
    save(result)
    if(result.result!=='pending'){
      console.log(result.result,repo+'/actions/runs/'+result.run)
      if(result.result!=='success'){
        process.exitCode=1
        if(baseline)dispatch(id,task)
      }
      return
    }
  }
  throw Error('Run still pending. Repeat the same command to check the unchanged commit.')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(e=>{console.error(e.message);process.exitCode=1})
}
