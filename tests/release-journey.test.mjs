import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'

function fakeRun(manifest,file,number,conclusion){
  const base='repos/demo/release'
  const repo={full_name:'demo/release',private:true,archived:false,default_branch:'main'}
  const sha=String(number).repeat(40)
  const run={id:number,run_attempt:1,repository:repo,head_repository:repo,head_sha:sha,head_branch:'main',
    event:'push',path:'.github/workflows/delivery-check.yml',status:'completed',conclusion}
  const job={id:90,run_id:number,head_sha:sha,name:'verify-delivery',conclusion,steps:[{name:'Verify delivery',conclusion}]}
  const blob=(path,text)=>({type:'blob',mode:'100644',path,sha:createHash('sha1')
    .update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex')})
  const text=JSON.stringify(manifest)
  const marker=blob('ci/delivery.json',text)
  const replies=new Map([
    [base,repo],[base+'/actions/runs/'+number,run],
    [base+'/actions/workflows/delivery-check.yml/runs?head_sha='+sha+'&per_page=100',{total_count:1,workflow_runs:[run]}],
    [base+'/git/ref/heads/main',{object:{sha}}],
    [base+'/git/trees/'+sha+'?recursive=1',{truncated:false,tree:[blob(file.path,file.content),marker]}],
    [base+'/git/blobs/'+marker.sha,{content:Buffer.from(text).toString('base64')}],
    [base+'/actions/runs/'+number+'/attempts/1/jobs?per_page=100',{total_count:1,jobs:[job]}]
  ])
  return [number,url=>{assert.ok(replies.has(url),url);return replies.get(url)},()=>{
    assert.equal(conclusion,'failure')
    return number===1?'error CS1002: synthetic compiler failure':'error NETSDK1045: synthetic SDK mismatch'
  }]
}

test('offline release from brief through failed CI, revision, restart and handoff',async t=>{
  const root=mkdtempSync(path('release-test-'))
  const load=p=>import(pathToFileURL(join(root,p)))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const p of ['apps/api/src','scripts','packages/memory','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])
    cpSync(path(p),join(root,p),{recursive:true})
  mkdirSync(join(root,'office/memory/private'),{recursive:true})
  writeFileSync(join(root,'office/memory/private/board.json'),JSON.stringify({version:1,projects:[],tasks:[]}))
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'mock')
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  process.env.AI_COMPANY_CLAUDE_PATH=cli
  const token=randomBytes(32).toString('hex')
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const {buildApi}=await load('apps/api/src/server.mjs')
  const {track,syncCI}=await load('scripts/delivery-ci.mjs')
  const {board,reviseTasks}=await load('scripts/workflow.mjs')
  const prompts=[]
  let respond
  const open=()=>buildApi({token,transport:()=>assert.fail('Unexpected transport'),executeClaude:async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    prompts.push(input)
    return {type:'result',subtype:'success',is_error:false,result:JSON.stringify(respond(input))}
  }})
  api=open()
  const call=async(url,payload,status=200)=>{
    const r=await api.inject({url,method:payload?'POST':'GET',headers,payload})
    assert.equal(r.statusCode,status,url+' returned '+r.statusCode)
    return r.json()
  }
  const input={id:'release',brief:'Azure DevOps Server pipeline for .NET API with IIS deployment and rollback',mode:'auto',strategy:'quality',lang:'en',ai:false,consent:false}
  const {tasks,revision}=await call('/v1/planner/preview',input)
  assert.deepEqual(tasks.map(t=>t.owner),['business-analyst','backend-developer','devops-engineer','devops-engineer','qa-engineer','code-reviewer'])
  assert.deepEqual(tasks.map(t=>t.after),[[],[0],[0,1],[2],[1,2,3],[1,2,3,4]])
  await call('/v1/planner/commit',{...input,tasks,revision,approved:true},201)
  assert.equal(prompts.length,0)
  reviseTasks(data=>{data.projects[0].repo='https://github.com/demo/release'},{before(){},after(){}})
  const worker=(suffix='',...args)=>call('/v1/worker/release'+suffix,...args)
  const preview=()=>worker('/preview',{model:'planned',reuse:false,drafts:false,limit:5})
  const execute=async(p,id)=>{
    await worker('/start',{ticket:p.ticket,consent:true},202)
    for(let n=0;n<200;n++){
      const state=await worker()
      if(!state.occupied){
        assert.equal(state.state,'complete',state.error)
        return state.items.find(item=>item.id===id)
      }
      await delay(30)
    }
    assert.fail('Worker timeout')
  }
  const approve=()=>({verdict:'approve',finding:'Synthetic review passed.'})
  for(const [index,{id,owner}] of board().tasks.entries()){
    const p=await preview()
    assert.deepEqual(p.queue.map(row=>row.id),[id])
    let file={path:'docs/'+id+'.md',content:'Synthetic evidence '+id+' version one'}
    respond=()=>({summary:'Fixture draft',files:[file]})
    let entry=await execute(p,id)
    if(index===2)assert.match(prompts.at(-1),/version two with corrected syntax/)
    const accept=(item,status)=>worker('/accept',{task:id,folder:item.folder,approved:true},status)
    const review=rework=>worker('/preview',{model:'review',focus:id,claudeLimit:3,rework})
    if(index){
      await accept(entry,409)
      respond=approve
      entry=await execute(await review(false),id)
    }
    if(index===1){
      const first=track('release',id)
      await accept(entry,409)
      const failed=syncCI('release',id,...fakeRun(first,file,1,'failure'))
      assert.equal(failed.action,'rework')
      assert.equal(failed.failure.owner,owner)
      await accept(entry,409)
      assert.equal((await preview()).queue.length,0)
      const repair=await review(true)
      assert.deepEqual(repair.queue.map(r=>r.owner),['backend-developer','code-reviewer','qa-engineer'])
      const old=entry
      file={...file,content:'Synthetic evidence '+id+' version two with corrected syntax'}
      let fix=true
      respond=input=>{
        if(!fix)return approve()
        fix=false
        assert.match(input,/compiler errors/)
        return {summary:'Fixed syntax',files:[file]}
      }
      entry=await execute(repair,id)
      assert.notEqual(entry.folder,old.folder)
      assert.equal(entry.votes.length,2)
      const second=track('release',id)
      assert.notEqual(first.digest,second.digest)
      await accept(entry,409)
      assert.throws(()=>syncCI('release',id,...fakeRun(first,file,2,'success')),/Wrong delivery revision/)
      assert.equal(syncCI('release',id,...fakeRun(second,file,3,'success')).status,'passed')
      await api.close()
      api=open()
      await accept(old,403)
    }
    if(index===2){
      const manifest=track('release',id)
      const failure=()=>syncCI('release',id,...fakeRun(manifest,file,4,'failure'))
      const incident=failure()
      assert.equal(incident.action,'investigate')
      assert.equal(incident.failure.code,'build-infrastructure')
      assert.equal(failure().duplicate,true)
      await accept(entry,409)
      const follow=incident.followup
      const investigation=await worker('/preview',{model:'sonnet',reuse:false,drafts:false,limit:5})
      assert.deepEqual(investigation.queue.map(r=>[r.id,r.owner]),[[follow,'devops-engineer']])
      respond=()=>({summary:'Runner check',files:[{path:'docs/sdk.md',content:'Simulated runner now has a compatible SDK.'}]})
      const report=await execute(investigation,follow)
      respond=approve
      await execute(await worker('/preview',{model:'review',focus:follow,claudeLimit:2,rework:false}),follow)
      await worker('/accept',{task:follow,folder:report.folder,approved:true})
      await accept(entry,409)
      assert.equal(syncCI('release',id,...fakeRun(manifest,file,5,'success')).status,'passed')
    }
    await accept(entry,200)
    assert.equal(board().tasks[index].status,'done')
  }
  await api.close()
  api=open()
  const final=(await call('/v1/board')).tasks
  assert.equal(final[1].ci.resolvedCode,'backend-compile')
  assert.equal(final[2].ci.resolvedCode,'build-infrastructure')
  assert.equal((await worker()).items.length,7)
  assert.equal(board().tasks.length,7)
  assert.ok(board().tasks.every(t=>t.status==='done'))
  assert.equal((await preview()).queue.length,0)
  t.diagnostic('Synthetic provider responses: '+prompts.length)
})
