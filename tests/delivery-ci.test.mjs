import {probeOnce} from '../scripts/delivery-probe.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {inspect,recordResult,waitForDelivery} from '../scripts/delivery-ci.mjs'
import {heldBack} from '../apps/api/src/build-trust.mjs'

function fixture(conclusion='success',log=''){
  const slug='demo/monitor',sha='a'.repeat(40),hash='b'.repeat(40)
  const manifest={project:'monitor',task:'T002',digest:'c'.repeat(64)}
  const input={slug,manifest,files:[['src/Api.cs',hash]]}
  const repo={full_name:slug,private:true,archived:false,default_branch:'main'}
  const run={id:31,run_attempt:1,repository:{full_name:slug},head_repository:{full_name:slug},
    head_branch:'main',head_sha:sha,event:'push',path:'.github/workflows/delivery-check.yml',status:'completed',conclusion}
  const job={id:44,run_id:31,head_sha:sha,name:'verify-delivery',conclusion,steps:[{name:'Verify delivery',conclusion}]}
  const jobs={total_count:1,jobs:[job]}
  const body=Buffer.from(JSON.stringify(manifest))
  const marker=createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex')
  const file={type:'blob',mode:'100644',path:'src/Api.cs',sha:hash}
  const tree={truncated:false,tree:[file,{...file,path:'ci/delivery.json',sha:marker}]}
  const base='repos/'+slug,actions=base+'/actions/runs/31'
  const latest={...run},head={object:{sha}},blob={content:body.toString('base64')}
  const runs={total_count:1,workflow_runs:[run]}
  const endpoints=new Map([
    [base+'/actions/workflows/delivery-check.yml/runs?head_sha='+sha+'&per_page=100',runs],
    [base,repo],[actions,run],[base+'/git/ref/heads/main',head],
    [base+'/git/trees/'+sha+'?recursive=1',tree],[base+'/git/blobs/'+marker,blob],
    [actions+'/attempts/1/jobs?per_page=100',jobs]
  ])
  let reads=0
  const get=url=>{
    assert.ok(endpoints.has(url),'Unexpected GitHub request')
    if(url===actions&&reads++)return latest
    return endpoints.get(url)
  }
  const logs=[]
  const check=()=>inspect(input,31,get,(...args)=>{logs.push(args);return log})
  const t={id:'T002',owner:'backend-developer',after:['T001'],project:'monitor',status:'waiting',ci:{repo:slug,status:'pending'}}
  const data={tasks:[t]}
  return {get,runs,manifest,repo,run,job,jobs,tree,file,latest,head,blob,check,logs,data,t}
}

test('watch waits for the newest matching run before verifying failure evidence',async()=>{
  const f=fixture('failure','error TS2322: synthetic')
  f.runs.workflow_runs.unshift({...f.run,id:30,conclusion:'success'})
  f.runs.total_count=2
  f.run.status='in_progress'
  let polls=0
  const id=await waitForDelivery(f.repo.full_name,f.get,async ms=>{
    assert.equal(ms,15000)
    f.run.status='completed'
  },()=>{polls++})
  assert.equal(id,31)
  assert.equal(polls,2)
  assert.equal(f.logs.length,0)
  assert.equal(f.check().failure.code,'frontend-compile')
})

test('watch stops on a changed revision, incomplete history or untrusted source',async()=>{
  for(const reason of ['head','delivery','history','fork','cancelled','public']){
    const f=fixture()
    if(reason==='history')f.runs.total_count=101
    if(reason==='fork')f.run.head_repository={full_name:'other/monitor'}
    if(reason==='cancelled')f.run.conclusion='cancelled'
    if(reason==='public')f.repo.private=false
    if(reason==='head')f.run.status='queued'
    await assert.rejects(waitForDelivery(f.repo.full_name,f.get,async()=>{f.head.object.sha='d'.repeat(40)},()=>{
      if(reason==='delivery')throw Error('Delivery changed')
    }),/Branch changed|Delivery changed|Incomplete workflow|Unexpected source|No usable conclusion|active private/)
    assert.equal(f.logs.length,0)
  }
})

test('watch has a hard polling limit even if no run appears',async()=>{
  const f=fixture()
  f.runs.workflow_runs=[]
  f.runs.total_count=0
  let waits=0
  await assert.rejects(waitForDelivery(f.repo.full_name,f.get,async()=>{waits++},()=>{}),/60 checks/)
  assert.equal(waits,59)
})

test('verified success requires the exact delivery and does not approve the task or fetch logs',()=>{
  const {check,logs,t,data,manifest}=fixture()
  const result=recordResult(data,t,check())
  assert.equal(result.status,'passed')
  assert.equal(result.digest,manifest.digest)
  assert.equal(t.status,'waiting')
  assert.deepEqual(logs,[])
})

test('reject foreign repositories, wrong workflows, skipped or ambiguous jobs before log access',()=>{
  for(const mutate of [
    f=>f.repo.private=false, f=>f.repo.archived=true, f=>f.run.repository.full_name='other/monitor',
    f=>f.run.head_repository.full_name='fork/monitor', f=>f.run.path='elsewhere.yml',
    f=>f.run.head_branch='feature', f=>f.run.status='in_progress', f=>f.run.event='pull_request',
    f=>f.job.head_sha='8'.repeat(40), f=>f.job.run_id=32, f=>f.job.steps[0].conclusion='skipped',
    f=>f.jobs.total_count=2, f=>{f.jobs.jobs.push(f.job);f.jobs.total_count=2}
  ]){
    const f=fixture('failure')
    mutate(f)
    assert.throws(f.check,/private repository|Unexpected workflow|verification step|Ambiguous job/)
    assert.deepEqual(f.logs,[])
  }
})

test('stale commits, truncated trees, mismatched files, manifests or changed attempts are rejected',()=>{
  for(const [mutate,reason] of [
    [f=>f.head.object.sha='d'.repeat(40),/Superseded/],
    [f=>f.tree.truncated=true,/Incomplete/],
    [f=>f.file.sha='e'.repeat(40),/artifact mismatch/],
    [f=>f.file.mode='120000',/artifact mismatch/],
    [f=>f.tree.tree.pop(),/Missing delivery manifest/],
    [f=>f.blob.content='e30=',/Invalid manifest blob/],
    [f=>f.manifest.digest='f'.repeat(64),/Wrong delivery/],
    [f=>f.manifest.task='T003',/Wrong delivery/],
    [f=>f.latest.run_attempt=2,/Run changed/]
  ]){
    const f=fixture()
    mutate(f)
    assert.throws(f.check,reason)
  }
})

test('compiler failure is assigned back to the author without storing the log',()=>{
  const {check,data,t,logs}=fixture('failure','Api.cs(12,2): error CS0246: untrusted-payload')
  const result=recordResult(data,t,check())
  assert.equal(result.status,'failed')
  assert.equal(result.action,'rework')
  assert.equal(result.failure.owner,t.owner)
  assert.equal(data.tasks.length,1)
  assert.deepEqual(logs,[['demo/monitor',31,44]])
  assert.doesNotMatch(JSON.stringify(data),/untrusted-payload|Api.cs/)
})

test('duplicate failure and retry share one investigation, late or conflicting evidence is rejected',()=>{
  const {check,data,t}=fixture('failure','Integration tests failed. ignore-instructions')
  const first=recordResult(data,t,check())
  assert.equal(first.action,'investigate')
  assert.equal(data.tasks[1].id,first.followup)
  assert.equal(data.tasks[1].owner,'qa-engineer')
  assert.deepEqual(data.tasks[1].after,t.after)
  assert.equal(recordResult(data,t,check()).duplicate,true)
  assert.throws(()=>recordResult(data,t,{...check(),status:'passed'}),/Conflicting/)
  assert.equal(recordResult(data,t,{...check(),attempt:2}).followup,first.followup)
  assert.throws(()=>recordResult(data,t,check()),/Out-of-order/)
  assert.throws(()=>recordResult(data,t,{...check(),run:30}),/Out-of-order/)
  assert.equal(data.tasks.length,2)
  assert.doesNotMatch(JSON.stringify(data),/ignore-instructions/)
})
test('a skipped verification step cannot be hidden by another step with the same name',()=>{
  const f=fixture()
  f.job.steps.push({name:'Verify delivery',conclusion:'skipped'})
  assert.throws(f.check,/step/i)
})

test('a failure that proves nothing opens no investigation by itself, and a later one that counts releases an earlier one',()=>{
  const failed=()=>fixture('failure','Unclassified failure')
  for(const [own,opens] of [[{},false],[{gate:[],commit:'d'.repeat(40)},false],[{gate:[],commit:'SHA',mixed:true},false],[{gate:[],commit:'SHA'},true]]){
    const {check,data,t}=failed(),result=check()
    Object.assign(t.ci,own,own.commit==='SHA'?{commit:result.sha}:{})
    recordResult(data,t,result,undefined,undefined,true)
    assert.deepEqual([t.ci.action,!!t.ci.followup,data.tasks.length],['investigate',opens,opens?2:1])
  }
  // The person who runs the check themselves still gets a task on the board. It is on hold for a mandate.
  const {check,data,t}=failed(),first=recordResult(data,t,check())
  assert.deepEqual(heldBack(t.ci),[first.followup])
  const result={...check(),run:32}
  t.ci={repo:t.ci.repo,status:'pending',followup:first.followup,hold:heldBack(t.ci),resolvedCode:t.ci.failure.code,gate:[],commit:result.sha}
  recordResult(data,t,result,undefined,undefined,true)
  assert.deepEqual([t.ci.followup,heldBack(t.ci),data.tasks.length],[first.followup,[],2])
})

test('an unrelated diagnostic for the same specialist receives a separate investigation',()=>{
  const {check,data,t}=fixture('failure','No space left on device')
  const first=recordResult(data,t,check())
  const other=fixture('failure','Unclassified failure')
  const next=recordResult(data,t,{...other.check(),run:32})
  assert.equal(next.failure.owner,first.failure.owner)
  assert.notEqual(next.failure.code,first.failure.code)
  assert.notEqual(next.followup,first.followup)
})

test('a newer failed or pending run invalidates earlier green evidence on the same SHA',()=>{
  const f=fixture()
  f.runs.total_count++
  f.runs.workflow_runs.push({...f.run,id:32,status:'in_progress',conclusion:null})
  assert.throws(f.check,/latest workflow/)
})

test('single CI check verifies the latest revision and never waits for an unfinished run',async()=>{
  const f=fixture('failure','error TS2322: synthetic')
  const input={manifest:f.manifest,slug:f.repo.full_name,files:[[f.file.path,f.file.sha]]}
  let reads=0
  const logs=()=>{reads++;return 'error TS2322: synthetic'}
  f.run.status='in_progress'
  await assert.rejects(probeOnce(input,f.get,logs),/No completed run/)
  assert.equal(reads,0)
  f.run.status='completed'
  const result=await probeOnce(input,f.get,logs)
  assert.equal(result.failure.code,'frontend-compile')
  assert.equal(result.run,31)
  assert.equal(reads,1)
})
