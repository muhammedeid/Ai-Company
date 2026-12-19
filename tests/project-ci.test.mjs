import test from 'node:test'
import assert from 'node:assert/strict'
import {publish,outcome,failedLog,classifyLog} from '../scripts/project-ci.mjs'

test('CI log fallback reads only the selected failed job and never retries a workflow',()=>{
  const args=[]
  const read=(_file,argv,options)=>{
    args.push(argv)
    assert.equal(options.shell,false)
    assert.equal(options.maxBuffer,2097152)
    return argv[0]==='api'?{status:1,stdout:'error CS1002'}:{status:0,stdout:'error TS2322: fixture'}
  }
  assert.equal(classifyLog(failedLog('owner/monitor',123,456,read)),'frontend-compile')
  assert.deepEqual(args,[
    ['api','--hostname','github.com','repos/owner/monitor/actions/jobs/456/logs'],
    ['run','view','123','--repo','github.com/owner/monitor','--job','456','--log-failed']
  ])
  assert.throws(()=>failedLog('owner/monitor',0,456,read),/Invalid job/)
  assert.equal(args.length,2)
})

test('CI log lookup stops on usable output and rejects incomplete reads',()=>{
  let reads=0
  const direct=()=>{reads++;return {status:0,stdout:'error CS1002'}}
  assert.equal(failedLog('owner/monitor',123,456,direct),'error CS1002')
  assert.equal(reads,1)
  const missing=()=>++reads===2?{status:0,stdout:'  '}:{status:0,error:Error('timeout'),stdout:'partial'}
  assert.equal(failedLog('owner/monitor',123,456,missing),null)
  assert.equal(reads,3)
})

test('private bootstrap uses one non-forced commit and refuses public or unrelated destinations',()=>{
  const repo={full_name:'owner/monitor',private:true,default_branch:'main'}
  const files={'db/test.sql':'-- test'}
  let published
  const api=(method,url,body)=>{
    if(url==='repos/owner/monitor')return null
    if(url==='user/repos'){assert.equal(body.private,true);return repo}
    if(url.endsWith('/git/ref/heads/main'))return {object:{sha:'head'}}
    if(url.endsWith('/commits/head'))return {tree:{sha:'base'}}
    if(url.endsWith('recursive=1'))return {tree:[{path:'README.md'}]}
    if(url.endsWith('/trees')){assert.equal(body.tree.length,1);return {sha:'tree'}}
    if(url.endsWith('/commits')){assert.deepEqual(body.parents,['head']);return {sha:'new'}}
    if(method==='PATCH')published=body
  }
  assert.equal(publish(api,'owner','monitor',files).sha,'new')
  assert.deepEqual(published,{sha:'new',force:false})
  assert.throws(()=>publish(()=>({...repo,private:false}),'owner','monitor',files),/private/)
  assert.throws(()=>publish((m,u,b)=>u.endsWith('recursive=1')?{tree:[{path:'app.ts'}]}:api(m,u,b),'owner','monitor',files),/unrelated/)
})

test('a green run requires the right repository, commit, job and executed step',()=>{
  const target={slug:'owner/monitor',branch:'main',sha:'a'.repeat(40)}
  const run={id:123,head_sha:target.sha,head_branch:'main',path:'.github/workflows/database-check.yml',
    repository:{full_name:target.slug},event:'push',status:'completed',conclusion:'success'}
  const step={name:'Run isolated migration and recovery checks',conclusion:'success'}
  const job={name:'verify-migration',head_sha:target.sha,conclusion:'success',steps:[step]}
  const api=(m,url)=>url.endsWith('/jobs')?{jobs:[job]}:{workflow_runs:[run]}
  assert.equal(outcome(api,target).result,'success')
  step.conclusion='skipped'
  assert.equal(outcome(api,target).result,'failed')
  run.head_sha='b'.repeat(40)
  assert.equal(outcome(api,target).result,'pending')
})

test('do not overwrite remote migration edits even with a matching marker',()=>{
  const marker={project:'monitor',task:'T001',blobs:{'db/test.sql':'original'}}
  const api=(method,url)=>{
    if(url==='repos/owner/monitor')return {full_name:'owner/monitor',private:true,default_branch:'main'}
    if(url.endsWith('/heads/main'))return {object:{sha:'head'}}
    if(url.endsWith('/commits/head'))return {tree:{sha:'base'}}
    if(url.endsWith('recursive=1'))return {tree:[{path:'ci/delivery.json',sha:'manifest'},{mode:'100644',path:'db/test.sql',sha:'manual'}]}
    if(url.endsWith('/blobs/manifest'))return {content:Buffer.from(JSON.stringify(marker)).toString('base64')}
    throw Error('Unexpected write')
  }
  assert.throws(()=>publish(api,'owner','monitor',{'db/test.sql':'changed','ci/delivery.json':JSON.stringify(marker)}),/Remote file changed/)
})
