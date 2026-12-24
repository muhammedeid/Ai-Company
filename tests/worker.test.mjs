import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'
import {parseFiles} from '../apps/api/src/artifacts.mjs'

test('reject unsafe output before any filesystem operation',()=>{
  for(const name of ['../leak.md','C:/a.js','a\\b.txt','/root.md','NUL.txt','dir/COM1.md','.git/x.md','.env','x.exe','a:b.md','foo//bar.md','x.js.']){
    assert.throws(()=>parseFiles(JSON.stringify({summary:'ok',files:[{path:name,content:'data'}]}),true,()=>false),name)
  }
  const unsafe=content=>JSON.stringify({summary:'ok',files:[{path:'x.ts',content}]})
  assert.throws(()=>parseFiles(unsafe('npm run test'),false,()=>false))
  assert.throws(()=>parseFiles(unsafe('password = value'),true,()=>false))
  assert.throws(()=>parseFiles(unsafe('private'),true,s=>s.includes('private')))
})

async function fixture(t){
  const root=mkdtempSync(path('worker-'))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills']){
    cpSync(path(file),join(root,file),{recursive:true})
  }
  mkdirSync(join(root,'office/board'))
  const tasks=['business-analyst','backend-developer','qa-engineer'].map((owner,i)=>({
    id:'T00'+(i+1),project:'monitor',owner,title:'Task '+i,status:i?'todo':'doing',
    after:i?['T00'+i]:[],route:'claude-standard',modelId:'sonnet',acceptance:'Review draft',rationale:'Testing'
  }))
  const seed=join(root,'office/board/tasks.json')
  writeFileSync(seed,JSON.stringify({version:1,projects:[{id:'monitor',brief:'DevOps status'}],tasks}))
  const load=file=>import(pathToFileURL(join(root,file)).href)
  const flow=await load('scripts/workflow.mjs')
  flow.initializeWorkspace()
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'fake')
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  process.env.AI_COMPANY_CLAUDE_PATH=cli
  const token=randomBytes(32).toString('hex')
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const calls=[]
  const behavior={respond:async input=>input.includes('Role: qa-engineer')?
    {summary:'Test plan',files:[{path:'check.md',content:'Test health endpoint'}]}:
    {summary:'Status API',files:[{path:'src/status.ts',content:'export const ready=true'}]}}
  const executeClaude=async (_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    calls.push(input)
    const response=await behavior.respond(input)
    return {type:'result',subtype:'success',is_error:false,result:typeof response==='string'?response:JSON.stringify(response)}
  }
  const {buildApi}=await load('apps/api/src/server.mjs')
  const open=()=>buildApi({token,executeClaude})
  api=open()
  const url='/v1/worker/monitor'
  const get=async(route='')=>(await api.inject({method:'GET',url:url+route,headers})).json()
  const post=(route,payload)=>api.inject({method:'POST',url:url+route,headers,payload})
  const preview=async(opts={})=>(await post('/preview',{model:'planned',reuse:true,drafts:true,limit:3,...opts})).json()
  const start=ticket=>post('/start',{ticket,consent:true})
  const finish=async()=>{
    for(let i=0;i<160;i++){const current=await get();if(!current.occupied)return current;await delay(20)}
    throw Error('Worker did not settle')
  }
  const room={lead:'business-analyst',participants:['business-analyst'],events:[
    {kind:'assignment',actor:'Owner',text:'Requirements',at:0},
    {kind:'reply',actor:'business-analyst',text:'# SRS · المتطلبات',at:1}
  ]}
  writeFileSync(join(root,'office/memory/private/room-monitor-T001.json'),JSON.stringify(room))
  const activity=async()=> (await api.inject({method:'GET',url:'/v1/providers',headers})).json().providers.find(p=>p.id==='claude').activity
  const gateway=async()=> (await load('apps/api/src/chat.mjs')).gatewayFor(api)
  return {gateway,activity,flow,root,calls,get,post,start,finish,seed,preview,behavior,reopen:async()=>{await api.close();api=open()}}
}

test('extended delivery viewer reads file seven and rejects invalid indices',async t=>{
  const {root,get,calls}=await fixture(t)
  const {saveFiles}=await import(pathToFileURL(join(root,'apps/api/src/artifacts.mjs')).href)
  const files=Array.from({length:7},(_,i)=>({path:'docs/note'+i+'.md',content:'Note '+i}))
  const entry={id:'T001',...saveFiles('monitor','T001',files)}
  writeFileSync(join(root,'office/memory/private/worker-monitor.json'),JSON.stringify({state:'idle',items:[entry],queue:[],calls:0}))
  assert.equal((await get('/files/T001/6')).content,'Note 6')
  for(const i of ['7','06','-1','6.0','6e0','99999999999999999999']){
    assert.equal((await get('/files/T001/'+i)).error.code,'missing')
  }
  writeFileSync(join(root,entry.folder,'docs/note6.md'),'changed')
  assert.equal((await get('/files/T001/6')).content,undefined)
  assert.equal(calls.length,0)
})

test('waiting kickoff allows only explicit local reuse of the original reply',async t=>{
  const {flow,root,calls,preview,start,finish}=await fixture(t)
  const file=join(root,'office/memory/private/room-monitor-T001.json')
  const room=JSON.parse(readFileSync(file,'utf8'))
  room.started={actor:'business-analyst',provider:'sonnet',at:1}
  writeFileSync(file,JSON.stringify(room))
  flow.setTask('T001','waiting','Review saved kickoff reply')
  assert.equal((await preview({reuse:false})).queue.length,0)
  room.events.at(-1).at=2
  writeFileSync(file,JSON.stringify(room))
  assert.equal((await preview()).queue.length,0)
  room.events.at(-1).at=1
  writeFileSync(file,JSON.stringify(room))
  const p=await preview({drafts:false})
  assert.deepEqual(p.queue.map(row=>row.provider),['saved'])
  assert.equal((await start(p.ticket)).statusCode,202)
  const state=await finish()
  assert.equal(state.state,'complete',state.error)
  assert.equal(state.calls,0)
  assert.equal(calls.length,0)
  assert.equal(state.items[0].provider,'saved')
  assert.equal(flow.board().tasks[0].status,'waiting')
})

test('approved batch saves an existing SRS, hands it off, writes code and survives restart',async t=>{
  const {flow,root,calls,get,post,start,finish,seed,preview,reopen}=await fixture(t)
  assert.equal((await preview({drafts:false})).queue.length,1)
  const p=await preview()
  assert.equal(p.queue.length,3)
  assert.equal(p.queue[0].provider,'saved')
  assert.equal(calls.length,0)
  assert.equal((await post('/start',{ticket:p.ticket,consent:false})).statusCode,403)
  assert.equal((await start(p.ticket)).statusCode,202)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(result.calls,2)
  assert.equal(calls.length,2)
  assert.match(calls[0],/المتطلبات/)
  assert.match(calls[1],/export const ready/)
  assert.equal((await start(p.ticket)).statusCode,403)
  const [first,second]=result.items
  assert.equal(readFileSync(join(root,first.folder,'SRS.md'),'utf8'),'# SRS · المتطلبات')
  assert.equal(readFileSync(join(root,second.folder,'src/status.ts'),'utf8'),'export const ready=true')
  assert.ok(flow.board().tasks.every(t=>t.status==='waiting'))
  assert.equal(JSON.parse(readFileSync(seed,'utf8')).tasks[0].status,'doing')
  await reopen()
  assert.equal((await get('/files/T001/0')).content,'# SRS · المتطلبات')
  assert.equal((await preview()).queue.length,0)
  const accept=e=>post('/accept',{task:e.id,folder:e.folder,approved:true})
  assert.equal((await accept(second)).statusCode,409)
  assert.equal((await accept(first)).statusCode,200)
  assert.equal(flow.board().tasks[0].status,'done')
  writeFileSync(join(root,second.folder,'src/status.ts'),'edited')
  assert.equal((await accept(second)).statusCode,409)
  assert.equal((await get('/files/T002/0')).content,undefined)
})

test('stop during a provider request discards its late output, resume skips delivered work',async t=>{
  const {calls,behavior,preview,start,get,finish,post}=await fixture(t)
  let release
  const original=behavior.respond
  behavior.respond=()=>new Promise(resolve=>{release=resolve})
  await start((await preview()).ticket)
  for(let i=0;i<100&&!release;i++)await delay(15)
  assert.ok(release)
  const current=await get()
  assert.equal((await post('/stop',{run:current.run})).statusCode,200)
  release(await original(''))
  const result=await finish()
  assert.equal(result.state,'stopped')
  assert.equal(result.items.length,1)
  assert.equal(calls.length,1)
  behavior.respond=original
  const resume=await preview({limit:1})
  assert.equal(resume.queue[0].id,'T002')
  await start(resume.ticket)
  assert.equal((await finish()).items.length,2)
})

test('stale approval and unsafe generated paths never change the board',async t=>{
  const {root,flow,behavior,preview,start,finish}=await fixture(t)
  const p=await preview()
  flow.setTask('T003','waiting','Manual hold')
  assert.equal((await start(p.ticket)).statusCode,412)
  behavior.respond=async()=>({summary:'Oops',files:[{path:'../escape.md',content:'bad'}]})
  await start((await preview({reuse:false})).ticket)
  assert.equal((await finish()).state,'failed')
  assert.equal(flow.board().tasks[0].status,'doing')
  assert.ok(!existsSync(join(root,'projects')))
})

test('reject linked project folders before writing',async t=>{
  const {root,preview,start,finish,flow}=await fixture(t)
  mkdirSync(join(root,'projects'))
  mkdirSync(join(root,'outside'))
  symlinkSync(join(root,'outside'),join(root,'projects/monitor'),'junction')
  await start((await preview()).ticket)
  assert.equal((await finish()).state,'failed')
  assert.equal(flow.board().tasks[0].status,'doing')
  assert.ok(!existsSync(join(root,'outside/generated')))
})

test('changing a prerequisite during generation prevents delivery and further calls',async t=>{
  const {preview,start,finish,behavior,flow,calls}=await fixture(t)
  const original=behavior.respond
  behavior.respond=async input=>{
    flow.setTask('T001','waiting','Manual hold')
    return original(input)
  }
  await start((await preview()).ticket)
  const result=await finish()
  assert.equal(result.error,'changed')
  assert.equal(result.items.length,1)
  assert.equal(calls.length,1)
  assert.equal(flow.board().tasks[1].status,'todo')
})

test('restart reports interrupted stop without issuing another call',async t=>{
  const {root,get,reopen,calls}=await fixture(t)
  writeFileSync(join(root,'office/memory/private/worker-monitor.json'),
    JSON.stringify({state:'stopping',items:[],queue:[{id:'T001',owner:'technical-writer',provider:'sonnet',title:'Guide',live:true}],calls:1}))
  await reopen()
  const report=await get()
  assert.equal(report.state,'interrupted')
  // Nothing runs after a restart, whatever the saved rows say.
  assert.equal(report.queue[0].live,false)
  assert.equal(calls.length,0)
})

const smart={model:'smart',shared:false,opus:false,claudeLimit:1}
test('abrupt exit after Smart dispatch holds the uncertain task without replay',async t=>{
  const {root,get,reopen,preview,post,calls}=await fixture(t)
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('./fixtures/interrupt-smart.mjs',import.meta.url))],{
    cwd:root,timeout:30000,encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined,
      AI_COMPANY_ENABLE_INSTINCT:'0',AI_COMPANY_ENABLE_AGY:'0'}
  })
  assert.ifError(child.error)
  assert.equal(child.status,71,child.stderr)
  assert.equal(readFileSync(join(root,'mock-dispatched'),'utf8'),'T001')
  const options={...smart,limit:1,callLimit:1,reuse:false,drafts:false}
  for(let cycle=0;cycle<2;cycle++){
    await reopen()
    const report=await get()
    assert.equal(report.state,'interrupted')
    assert.equal(report.calls,1)
    assert.equal(report.recovery.find(f=>f.id==='T001')?.reason,'pending')
    assert.equal(report.items.length,0)
    const plan=await preview(options)
    assert.equal(plan.queue.length,0)
    assert.equal(plan.blocked.find(row=>row.id==='T001')?.reason,'uncertain')
    assert.equal((await post('/preview',{...options,recover:'T001'})).statusCode,412)
    assert.equal(calls.length,0)
  }
})

test('smart preview blocks a shared route for private project context without spending calls',async t=>{
  const {preview,flow,calls,start}=await fixture(t)
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  const options={...smart,shared:true,claudeLimit:0}
  const original=await preview(options)
  assert.equal(original.queue.find(row=>row.id==='T002')?.provider,'instinct')
  const brief='Confidential customer data'
  flow.reviseTasks(data=>{data.projects.find(p=>p.id==='monitor').brief=brief})
  assert.equal(flow.board().projects.find(p=>p.id==='monitor').brief,brief)
  const plan=await preview(options)
  assert.equal(plan.blocked.find(row=>row.id==='T002')?.reason,'privateContext')
  assert.equal((await start(original.ticket)).statusCode,412)
  assert.ok(!plan.queue.some(row=>row.provider==='instinct'))
  assert.equal(calls.length,0)
})

test('a change that the owner asked for on earlier work counts in the private check of later work',async t=>{
  const {root,flow,preview,calls}=await fixture(t)
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  const {saveFiles}=await import(pathToFileURL(join(root,'apps/api/src/artifacts.mjs')).href)
  const entry={id:'T001',...saveFiles('monitor','T001',[{path:'SRS.md',content:'# Requirements'}])}
  flow.setTask('T001','done','Owner accepted '+entry.folder)
  const plan=async text=>{
    writeFileSync(join(root,'office/memory/private/worker-monitor.json'),JSON.stringify({state:'idle',items:[{...entry,asked:[{at:1,text}]}],queue:[],calls:0}))
    const {queue,blocked}=await preview({...smart,shared:true,claudeLimit:0})
    return [queue,blocked].map(rows=>rows.find(row=>row.id==='T002')).map((row,i)=>i?row?.reason:row?.provider)
  }
  assert.deepEqual(await plan('Name the branch'),['instinct',undefined])
  assert.deepEqual(await plan('Confidential customer data'),[undefined,'privateContext'])
  assert.equal(calls.length,0)
})

test('focused Smart recovery reserves attempts across restart and never repeats siblings',async t=>{
  const {preview,start,finish,behavior,calls,reopen,post}=await fixture(t)
  behavior.respond=async()=>({broken:true})
  const options={...smart,reuse:false,limit:1,claudeLimit:1,drafts:false}
  await start((await preview(options)).ticket)
  const failed=await finish()
  assert.equal(failed.state,'partial')
  assert.equal(failed.recovery[0].attempts,0)
  assert.equal((await preview(options)).blocked[0].reason,'retryPreview')
  const retry={...options,recover:'T001'}
  assert.equal((await post('/preview',{...retry,shared:true})).statusCode,400)
  assert.equal((await post('/preview',{...retry,recover:'T002'})).statusCode,412)
  assert.equal((await preview({...retry,claudeLimit:0})).blocked[0].reason,'budget')
  for(const attempt of [1,2]){
    await reopen()
    const plan=await preview(retry)
    assert.deepEqual(plan.queue.map(row=>row.id),['T001'])
    assert.equal(plan.queue[0].retry.attempt,attempt)
    assert.equal(plan.queue[0].provider,'sonnet')
    assert.equal(calls.length,attempt)
    assert.equal((await start(plan.ticket)).statusCode,202)
    assert.equal((await finish()).recovery[0].attempts,attempt)
    assert.equal((await start(plan.ticket)).statusCode,403)
  }
  assert.equal((await post('/preview',retry)).statusCode,412)
  assert.equal((await preview(options)).blocked[0].reason,'retryLimit')
  assert.equal(calls.length,3)
})

test('focused Smart recovery clears only a successful delivery after a provider failure',async t=>{
  const {preview,start,finish,behavior,calls}=await fixture(t)
  const options={...smart,reuse:false,limit:1,claudeLimit:1,drafts:false}
  behavior.respond=async()=>{throw Error('test transport failure')}
  await start((await preview(options)).ticket)
  const failed=await finish()
  assert.equal(failed.error,'provider')
  assert.equal(failed.recovery[0].reason,'provider')
  behavior.respond=async()=>'# Requirements\nSynthetic user story and acceptance examples'
  const retry=await preview({...options,recover:'T001'})
  assert.equal(calls.length,1)
  await start(retry.ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.deepEqual(result.recovery,[])
  assert.deepEqual(result.items.map(r=>r.id),['T001'])
  assert.equal(calls.length,2)
})

test('combined call limit covers shared routes, excludes saved work and validates input',async t=>{
  const {preview,post,calls}=await fixture(t)
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  const options={...smart,shared:true,claudeLimit:0,limit:3,reuse:true,drafts:true}
  for(const callLimit of [-1,17,0.5,'1',null]){
    assert.equal((await post('/preview',{...options,callLimit})).statusCode,400)
  }
  assert.equal((await post('/preview',{...options,requireEvidence:1})).statusCode,400)
  const zero=await preview({...options,callLimit:0})
  assert.deepEqual(zero.limits,{all:0,claude:0})
  assert.deepEqual(zero.queue.map(row=>row.provider),['saved'])
  assert.equal(zero.blocked[0].reason,'callLimit')
  const one=await preview({...options,callLimit:1})
  assert.deepEqual(one.queue.map(row=>row.provider),['saved','instinct'])
  assert.equal(one.blocked[0].reason,'callLimit')
  const claude=await preview({...options,shared:false,claudeLimit:2,callLimit:1})
  assert.deepEqual(claude.queue.map(row=>row.provider),['saved','sonnet'])
  assert.equal(claude.blocked[0].reason,'callLimit')
  assert.equal(calls.length,0)
})

test('smart workload is optional, keeps owners and respects the call limit',async t=>{
  const {preview,flow,calls,post}=await fixture(t)
  flow.reviseTasks(data=>{
    const [first,second,third]=data.tasks
    second.owner=first.owner
    second.after=[]
    third.after=[]
  })
  const options={...smart,limit:3,reuse:true,drafts:true}
  assert.equal((await post('/preview',{...options,balance:1})).statusCode,400)
  assert.deepEqual((await preview(options)).queue.map(r=>r.id),['T001','T002'])
  const plan=await preview({...options,balance:true})
  assert.deepEqual(plan.queue.map(r=>r.id),['T001','T003'])
  assert.equal(plan.queue[1].owner,'qa-engineer')
  assert.deepEqual(plan.queue[1].workload,{doing:0,queued:0})
  assert.equal(plan.blocked.find(r=>r.id==='T002')?.reason,'budget')
  assert.equal(calls.length,0)
})

test('Office exposes provider cooldown in previews without blocking saved work',async t=>{
  const {gateway,preview,activity}=await fixture(t)
  const g=await gateway()
  for(let i=0;i<3;i++)await assert.rejects(g.request({
    provider:'sonnet',prompt:'fixture',consent:true,recheck:()=>{},
    executeClaude:async()=>{throw Error('mock unavailable')}
  }))
  const plan=await preview(smart)
  assert.ok(plan.blocked.some(row=>row.id==='T002'&&row.reason==='cooldown'))
  assert.deepEqual(plan.queue.map(row=>row.provider),['saved'])
  assert.equal((await activity()).attempts,3)
})

test('Office exposes per-instance worker activity without counting preview, reuse or status reads',async t=>{
  const {activity,preview,start,finish,reopen,calls}=await fixture(t)
  const plan=await preview(smart)
  assert.equal((await activity()).attempts,0)
  await start(plan.ticket)
  assert.equal((await finish()).state,'complete')
  const value=await activity()
  assert.equal(value.attempts,1)
  assert.equal(value.active,0)
  assert.equal(value.failures,0)
  assert.ok(Number.isInteger(value.meanMs))
  assert.deepEqual(await activity(),value)
  await reopen()
  assert.equal((await activity()).attempts,0)
  assert.equal(calls.length,1)
})

test('decision report retains Smart reasons after restart without prompts or extra calls',async t=>{
  const {preview,start,finish,get,reopen,calls}=await fixture(t)
  const plan=await preview(smart)
  const decision=plan.queue.find(row=>row.id==='T002')
  assert.ok(decision.policy.rule)
  await start(plan.ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  await reopen()
  const report=await get()
  const item=report.items.find(row=>row.id==='T002')
  assert.deepEqual(item.policy,decision.policy)
  assert.equal(item.provider,decision.provider)
  assert.equal(report.items.find(row=>row.id==='T001').policy,undefined)
  for(const field of ['payload','memory','history','prompt'])assert.ok(!Object.hasOwn(item,field))
  assert.equal(calls.length,1)
})

test('smart batch enforces the approved Claude cap and exposes the decision',async t=>{
  const {preview,start,finish,calls,post}=await fixture(t)
  const zero=await preview({...smart,claudeLimit:0})
  assert.deepEqual(zero.queue.map(r=>r.provider),['saved'])
  assert.equal(zero.blocked[0].reason,'budget')
  for(const invalid of [-1,17,0.5,'1',null]){
    const res=await post('/preview',{...smart,claudeLimit:invalid,limit:3,drafts:true,reuse:true})
    assert.equal(res.statusCode,400)
  }
  const p=await preview(smart)
  assert.deepEqual(p.queue.map(r=>r.provider),['saved','sonnet'])
  assert.deepEqual(p.queue.map(r=>r.execution.id),['local-reuse','claude-restricted'])
  assert.deepEqual(p.queue.map(r=>r.execution.maxCalls),[0,1])
  assert.equal(p.blocked[0].id,'T003')
  assert.equal(p.blocked[0].reason,'budget')
  assert.equal(calls.length,0)
  await start(p.ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(result.items[1].tier,'implementation')
  assert.equal(calls.length,1)
  assert.equal((await preview(smart)).queue[0].provider,'haiku')
})

test('Office exposes a suggestion only in blocked rows until preferences are previewed again',async t=>{
  const {gateway,preview,calls}=await fixture(t)
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  const g=await gateway()
  for(let i=0;i<3;i++)await assert.rejects(g.request({
    provider:'instinct',role:'qa-engineer',prompt:'fixture',consent:true,recheck:()=>{},
    transport:async()=>{throw Error('mock unavailable')}
  }))
  const plan=await preview({...smart,shared:true})
  assert.deepEqual(plan.queue.map(row=>row.provider),['saved'])
  const row=plan.blocked.find(item=>item.id==='T002')
  assert.equal(row.reason,'cooldown')
  assert.deepEqual(row.alternative,{provider:'sonnet',antigravity:false})
  const limited=await preview({...smart,shared:true,claudeLimit:0})
  assert.equal(limited.blocked.find(item=>item.id==='T002').alternative,undefined)
  const revised=await preview(smart)
  assert.notEqual(revised.ticket,plan.ticket)
  assert.equal(revised.queue[1].provider,'sonnet')
  assert.equal(g.snapshot('instinct').attempts,3)
  assert.equal(calls.length,0)
})

test('smart preview requires explicit shared route opt-in and rechecks it at start',async t=>{
  const {preview,start,calls}=await fixture(t)
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  assert.equal((await preview(smart)).queue[1].provider,'sonnet')
  const plan=await preview({...smart,shared:true,claudeLimit:0})
  assert.deepEqual(plan.queue.map(r=>r.provider),['saved','instinct','instinct'])
  delete process.env.AI_COMPANY_ENABLE_INSTINCT
  assert.equal((await start(plan.ticket)).statusCode,412)
  assert.equal(calls.length,0)
})
 
test('malformed reply releases the claim, holds descendants and continues an independent task',async t=>{
  const {flow,behavior,preview,start,calls,finish}=await fixture(t)
  flow.reviseTasks(data=>{
    data.tasks[0].status='todo'
    data.tasks[2].after=[]
  },{before(){},after(){}})
  const original=behavior.respond
  behavior.respond=async input=>{
    if(input.includes('Role: business-analyst')){
      assert.equal(flow.board().tasks[0].status,'doing')
      return {broken:true}
    }
    return original(input)
  }
  await start((await preview({reuse:false})).ticket)
  const result=await finish()
  assert.equal(result.state,'partial',result.error)
  assert.deepEqual(result.issues,[{id:'T001',reason:'file-count'},{id:'T002',reason:'dependencies'}])
  assert.deepEqual(result.items.map(x=>x.id),['T003'])
  assert.deepEqual(flow.board().tasks.map(x=>x.status),['todo','todo','waiting'])
  assert.equal(calls.length,2)
  assert.deepEqual((await preview()).queue.map(x=>x.id),['T001','T002'])
})

test('recognize Markdown and a fenced file envelope while enforcing safe paths',()=>{
  const parse=s=>parseFiles(s,true,()=>false)
  assert.equal(parse('# API contract\nGET /builds').files[0].path,'deliverable.md')
  const raw=JSON.stringify({files:[{path:'docs/ui.html',content:'<main>Dashboard</main>'}]})
  assert.equal(parse('Draft\n```json\n'+raw+'\n```').files[0].path,'docs/ui.html')
  assert.throws(()=>parse('incomplete {'),/format/)
  assert.throws(()=>parse(raw.replace('docs','..')),/path/)
})

test('architecture draft keeps embedded API examples and passes the whole document downstream',async t=>{
  const {flow,behavior,preview,start,finish,calls,get}=await fixture(t)
  const spec='# API contract\n\nGET /builds\n```json\n{"builds":[]}\n```\n\nVerify permissions.'
  flow.reviseTasks(data=>{
    data.tasks[0].owner='software-architect'
    data.tasks[0].status='todo'
  },{before(){},after(){}})
  const original=behavior.respond
  behavior.respond=async input=>input.includes('Role: software-architect')?spec:original(input)
  await start((await preview({limit:2,reuse:false})).ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(result.items[0].files[0],'T001-spec.md')
  assert.equal((await get('/files/T001/0')).content,spec)
  assert.match(calls[1],/Verify permissions/)
})

test('contract review gates completion, uses both developers and invalidates votes on rework',async t=>{
  const {flow,behavior,preview,start,finish,calls,get,post,root,reopen}=await fixture(t)
  flow.reviseTasks(data=>{
    data.tasks[0].owner='software-architect'
    data.tasks[0].title='Define shared API contract'
    data.tasks[0].status='todo'
  },{before(){},after(){}})
  behavior.respond=async()=> '# Contract\nGET /builds'
  await start((await preview({limit:1,reuse:false})).ticket)
  const first=(await finish()).items[0]
  const accept=entry=>post('/accept',{task:entry.id,folder:entry.folder,approved:true})
  assert.equal((await accept(first)).statusCode,409)
  const review=async (cap,rework=false)=>(await post('/preview',{model:'review',claudeLimit:cap,rework})).json()
  const p=await review(1)
  assert.deepEqual(p.queue.map(r=>r.owner),['backend-developer'])
  behavior.respond=async()=>({verdict:'changes',finding:'Document the 404 response.'})
  await start(p.ticket)
  const pending=await finish()
  assert.equal(pending.state,'complete',pending.error)
  assert.equal(pending.items[0].changes,true)
  await reopen()
  const next=await review(2,true)
  assert.deepEqual(next.queue.map(r=>r.owner),['frontend-developer','software-architect'])
  behavior.respond=async input=>input.startsWith('Role: software-architect')?'# Revised\nGET /builds with 404':{verdict:'approve',finding:'GET matches the consuming view.'}
  await start(next.ticket)
  const revised=await finish()
  assert.equal(revised.state,'complete',revised.error)
  assert.equal(revised.items[0].votes.length,0)
  assert.notEqual(revised.items[0].folder,first.folder)
  assert.equal((await accept(revised.items[0])).statusCode,409)
  assert.match((await get('/files/T001/0')).content,/404/)
  assert.match(calls[3],/Document the 404/)
  await start((await review(3,true)).ticket)
  const result=await finish()
  assert.equal(result.calls,2)
  assert.equal(result.items[0].votes.length,2)
  const room=JSON.parse(readFileSync(join(root,'office/memory/private/room-monitor-T001.json'),'utf8'))
  assert.ok(room.participants.includes('frontend-developer'))
  assert.equal(room.events.filter(e=>e.kind==='assessment').length,4)
  assert.equal((await accept(result.items[0])).statusCode,200)
})

test('database reviews use independent roles and preserve accepted parent context',async t=>{
  const {flow,behavior,preview,start,finish,post,calls}=await fixture(t)
  flow.reviseTasks(data=>{data.tasks[1].owner='database-engineer'},{before(){},after(){}})
  await start((await preview({limit:1})).ticket)
  const first=(await finish()).items[0]
  await post('/accept',{task:first.id,folder:first.folder,approved:true})
  behavior.respond=async()=>({summary:'Migration',files:[{path:'docs/schema.md',content:'migration plan'}]})
  await start((await preview({limit:1})).ticket)
  await finish()
  assert.match(calls[0],/"boardStatus":"done"/)
  const p=(await post('/preview',{model:'review',claudeLimit:2,rework:false})).json()
  assert.deepEqual(p.queue.map(row=>row.owner),['software-architect','backend-developer'])
  behavior.respond=async()=>({verdict:'approve',finding:'Reviewed schema plan'})
  await start(p.ticket)
  assert.equal((await finish()).state,'complete')
  assert.match(calls[1],/المتطلبات/)
})

test('focused contract rework reserves only the author and fresh reviewers within the cap',async t=>{
  const {flow,behavior,preview,start,finish,post,calls}=await fixture(t)
  flow.reviseTasks(data=>{
    data.tasks[0].owner='software-architect'
    data.tasks[0].title='Define shared API contract'
    data.tasks[0].status='todo'
    data.tasks[1].after=[]
    data.tasks[1].owner='database-engineer'
  },{before(){},after(){}})
  behavior.respond=async()=> '# Contract\nGET /builds'
  await start((await preview({limit:2,reuse:false})).ticket)
  const initial=await finish()
  assert.equal(initial.items.length,2)
  const scope=async (cap,rework)=>(await post('/preview',{model:'review',focus:'T001',claudeLimit:cap,rework})).json()
  behavior.respond=async()=>({verdict:'changes',finding:'Resolve the PM scope. Sign off both developers.'})
  await start((await scope(2,false)).ticket)
  assert.equal((await finish()).items[0].votes.length,2)
  assert.equal((await scope(1,true)).queue.length,1)
  const p=await scope(3,true)
  assert.deepEqual(p.queue.map(r=>r.owner),['software-architect','backend-developer','frontend-developer'])
  assert.ok(p.queue.every(r=>r.id==='T001'))
  behavior.respond=async input=>{
    assert.match(input,/Never fabricate votes/)
    if(input.startsWith('Role: software-architect'))return {summary:'Scope revised',files:[
      {path:'T001-spec.md',content:'# API v2\nPM may read project builds.'},
      {path:'docs/openapi.yaml',content:'openapi: 3.0.3'}
    ]}
    assert.match(input,/PM may read project builds/)
    assert.match(input,/docs\/openapi.yaml/)
    return {verdict:'approve',finding:'PM scope clarified.'}
  }
  await start(p.ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(result.calls,3)
  assert.equal(result.items[0].votes.length,2)
  assert.equal(result.items[0].changes,false)
  assert.equal(result.items[1].votes.length,0)
  assert.equal(calls.length,7)
})

test('review decisions accept explicit labels and legacy JSON but reject ambiguous replies',async()=>{
  const {verdict}=await import('../apps/api/src/reviews.mjs')
  const parse=s=>verdict(s,()=>false)
  assert.equal(parse('**Approved**\r\nThe schema matches.').verdict,'approve')
  assert.equal(parse('CHANGES_REQUESTED\nFix field names.').verdict,'changes')
  assert.equal(parse('```json\n{"verdict":"changes requested","reason":"Clarify roles."}\n```').verdict,'changes')
  assert.equal(parse('{"verdict":"approved","finding":"'+ 'a'.repeat(650)+'"}').finding.length,650)
  assert.throws(()=>parse('I could approve this.'),/review-format/)
  assert.throws(()=>parse('APPROVE'),/review-missing/)
  assert.throws(()=>parse('APPROVE\nDetails\nCHANGES_REQUESTED'),/review-ambiguous/)
  assert.throws(()=>parse('{"verdict":"changes","verdict":"approve","finding":"ok"}'),/review-ambiguous/)
  assert.throws(()=>parse('APPROVE\n'+ 'x'.repeat(4001)),/review-length/)
  assert.throws(()=>parse('APPROVE\npassword = example'),/unsafe/)
})

test('failed frontend review stays pending without repeating backend, triggering rework or spending extra calls',async t=>{
  const {flow,behavior,preview,start,finish,post,calls,reopen}=await fixture(t)
  flow.reviseTasks(data=>{
    data.tasks[0].owner='software-architect'
    data.tasks[0].title='Shared API contract'
    data.tasks[0].status='todo'
  },{before(){},after(){}})
  behavior.respond=async()=> '# Contract\nGET /builds'
  await start((await preview({limit:1,reuse:false})).ticket)
  const first=(await finish()).items[0]
  const review=async (cap,rework)=>(await post('/preview',{model:'review',focus:'T001',claudeLimit:cap,rework})).json()
  behavior.respond=async input=>input.startsWith('Role: backend-developer')?'APPROVE\nGET matches the controller.':'No clear decision.'
  await start((await review(3,true)).ticket)
  const partial=await finish()
  assert.equal(partial.state,'partial',partial.error)
  assert.equal(partial.calls,2)
  assert.deepEqual(partial.issues,[{id:'T001',role:'frontend-developer',reason:'review-format'}])
  assert.equal(partial.items[0].votes.length,1)
  assert.equal((await post('/accept',{task:first.id,folder:first.folder,approved:true})).statusCode,409)
  await reopen()
  const p=await review(1,false)
  assert.deepEqual(p.queue.map(r=>r.owner),['frontend-developer'])
  behavior.respond=async()=>({verdict:'Approved',finding:'All response fields match. '.repeat(24)})
  await start(p.ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(result.calls,1)
  assert.equal(calls.length,4)
  assert.equal(result.items[0].folder,first.folder)
  assert.deepEqual(result.items[0].votes.map(v=>v.role),['backend-developer','frontend-developer'])
})

test('delivery notes are optional, unicode-safe, and cannot bypass content checks',()=>{
  const parse=(summary,path='docs/review.md')=>parseFiles(JSON.stringify({
    summary,summaryDetail:'untrusted metadata',files:[{path,content:'Draft'}]
  }),true,()=>false)
  for(const value of [null,undefined,'   ',{},42,[]]){
    assert.match(parse(value).summary,/ready for review/)
    assert.equal(parse(value).summaryDetail,undefined)
  }
  assert.equal(parse(['Plan','Review']).summary,'Plan Review')
  const note='a'.repeat(418)+'🙂 Verify restore before deployment'
  const result=parse(note)
  assert.equal(result.summaryDetail,note)
  assert.equal(result.summary,'a'.repeat(418)+'…')
  assert.throws(()=>parse(note+' password = value'),/unsafe/)
  assert.throws(()=>parse(note,'../escape.md'),/path/)
})

test('database revision preserves four files and long notes in one call across restart',async t=>{
  const {flow,behavior,preview,start,finish,post,get,reopen,calls}=await fixture(t)
  flow.reviseTasks(data=>{data.tasks[1].owner='database-engineer'},{before(){},after(){}})
  await start((await preview({limit:1})).ticket)
  const first=(await finish()).items[0]
  await post('/accept',{task:first.id,folder:first.folder,approved:true})
  const paths=['db/002_notify_rbac_down.sql','db/002_notify_rbac_up.sql','db/test_002.sql','docs/db-migration-notes.md']
  const files=version=>paths.map(path=>({path,content:'-- mock '+version+' '+path}))
  behavior.respond=async()=>({files:files('original'),summary:'Draft'})
  await start((await preview({limit:1})).ticket)
  const old=(await finish()).items[1]
  const review=async (cap,rework)=>(await post('/preview',{model:'review',focus:old.id,claudeLimit:cap,rework})).json()
  behavior.respond=async input=>({verdict:input.startsWith('Role: backend-developer')?'changes':'approve',finding:'Align migration notes.'})
  await start((await review(2,false)).ticket)
  assert.equal((await finish()).items[1].changes,true)
  const summary='Migration 002. '.repeat(36)+'\nNot executed. Verify recovery on disposable data.'
  behavior.respond=async()=>({summary,files:files('updated')})
  const before=calls.length
  await start((await review(1,true)).ticket)
  const result=await finish()
  assert.equal(result.state,'complete',result.error)
  assert.equal(calls.length-before,1)
  await reopen()
  const revised=(await get()).items[1]
  assert.notEqual(revised.folder,old.folder)
  assert.deepEqual(revised.files,paths)
  assert.equal(revised.votes.length,0)
  assert.ok(revised.summary.length<=420)
  assert.equal(revised.summaryDetail,summary)
  for(const [i,path] of paths.entries())assert.equal((await get('/files/T002/'+i)).content,'-- mock updated '+path)
})

// Only this isolated fixture supplies CI events and model responses. TypeScript
// checks the actual saved file. No generated program is executed or published.
for(const succeeds of [true,false])test('TypeScript CI recovery '+(succeeds?'requires fresh evidence and owner acceptance':'stops after two fixes across restart'),async t=>{
  const {flow,root,behavior,preview,start,finish,post,get,reopen,calls}=await fixture(t)
  const {default:ts}=await import('typescript')
  const {diagnose}=await import('../scripts/ci-diagnostics.mjs')
  const {fingerprint}=await import('../apps/api/src/sql-evidence.mjs')
  const repo='owner/monitor'
  const revise=fn=>flow.reviseTasks(fn,{before(){},after(){}})
  revise(data=>{
    data.projects[0].repo='https://github.com/'+repo
    Object.assign(data.tasks[0],{owner:'frontend-developer',status:'todo',title:'Expose build state',acceptance:'Export ready as a boolean.'})
  })
  const output=value=>({summary:'Build state',files:[{path:'src/status.ts',content:'export const ready: boolean = '+value} ]})
  behavior.respond=async()=>output('1')
  await start((await preview({limit:1,reuse:false})).ticket)
  assert.equal((await finish()).state,'complete')
  const receipt=()=>JSON.parse(readFileSync(join(root,'office/memory/private/worker-monitor.json'),'utf8')).items.find(e=>e.id==='T001')
  function compile(){
    const entry=receipt()
    const file=join(root,entry.folder,'src/status.ts')
    const program=ts.createProgram([file],{noEmit:true,strict:true,types:[],skipLibCheck:true,target:ts.ScriptTarget.ES2022})
    const source=program.getSourceFile(file)
    assert.ok(source)
    const errors=ts.getPreEmitDiagnostics(program).filter(d=>d.category===ts.DiagnosticCategory.Error)
    const ci={repo,digest:fingerprint(entry),status:errors.length?'failed':'passed'}
    if(errors.length){
      assert.deepEqual(errors.map(e=>e.code),[2322])
      const log=ts.formatDiagnostics(errors,{getCurrentDirectory:()=>root,getCanonicalFileName:s=>s,getNewLine:()=>'\n'})
      ci.failure=diagnose(log)
      assert.equal(ci.failure.code,'frontend-compile')
      assert.equal(ci.failure.owner,entry.owner)
      ci.action='rework'
    }
    revise(data=>{data.tasks[0].ci=ci})
    return ci
  }
  const review=async()=> (await post('/preview',{model:'review',focus:'T001',claudeLimit:3,rework:true})).json()
  const accept=async()=> (await post('/accept',{task:'T001',folder:receipt().folder,approved:true})).statusCode
  assert.equal(compile().status,'failed')
  for(const attempt of [1,2]){
    const plan=await review()
    assert.deepEqual(plan.queue.map(r=>r.owner),['frontend-developer','code-reviewer','qa-engineer'])
    assert.equal(plan.queue[0].ciFix,true)
    const value=succeeds&&attempt===2?'true':String(attempt+1)
    behavior.respond=async input=>{
      if(input.startsWith('Role: frontend-developer'))return output(value)
      assert.ok(input.includes('ready: boolean = '+value))
      return {verdict:'approve',finding:'Reviewed the draft. Compiler evidence required.'}
    }
    assert.equal((await start(plan.ticket)).statusCode,202)
    const done=await finish()
    assert.equal(done.state,'complete',done.error)
    assert.equal(done.items[0].votes.length,2)
    assert.equal(done.items[0].ci,'pending')
    assert.equal(await accept(),409)
    assert.equal(compile().status,succeeds&&attempt===2?'passed':'failed')
    await reopen()
    assert.equal(receipt().ciAttempts,attempt)
  }
  assert.equal(flow.board().tasks[0].status,'waiting')
  if(succeeds){
    assert.equal((await get()).items[0].ci,'passed')
    assert.equal(await accept(),200)
    assert.equal(flow.board().tasks[0].status,'done')
  }else{
    const blocked=await review()
    assert.equal(blocked.queue.length,0)
    assert.ok(blocked.blocked.some(r=>r.reason==='ci-limit'))
    assert.equal(await accept(),409)
  }
  assert.equal(calls.length,7)
})

test('focused CI review pins Antigravity and saves independent votes after restart',async t=>{
  const {flow,root,behavior,preview,start,finish,post,get,reopen,calls}=await fixture(t)
  const {default:child}=await import('node:child_process')
  const {syncBuiltinESMExports}=await import('node:module')
  const {fingerprint}=await import('../apps/api/src/sql-evidence.mjs')
  const {diagnose}=await import('../scripts/ci-diagnostics.mjs')
  const exe=join(root,process.platform==='win32'?'agy.exe':'agy')
  writeFileSync(exe,'mock')
  process.env.AI_COMPANY_AGY_PATH=exe
  process.env.AI_COMPANY_AGY_MODEL='demo'
  process.env.AI_COMPANY_ENABLE_AGY='1'
  const reviews=[]
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
  t.mock.method(child,'execFile',(file,args,opts,cb)=>{
    assert.equal(file,exe)
    return {stdin:{on(){},end(input){
      if(args[0]==='login')return cb(null,'')
      reviews.push(JSON.parse(input).message.content)
      const result={status:'SUCCESS',num_turns:1,response:'APPROVE\nBoolean mapping corrected.'}
      cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'result',result}].map(r=>JSON.stringify(r)).join('\n'))
    }}}
  })
  syncBuiltinESMExports()
  const revise=fn=>flow.reviseTasks(fn,{before(){},after(){}})
  revise(data=>{
    data.projects[0].repo='https://github.com/owner/monitor'
    Object.assign(data.tasks[0],{owner:'frontend-developer',status:'todo',title:'Build badge'})
  })
  const output=value=>({summary:'Mapping',files:[{path:'src/status.ts',content:'export const ready: boolean = '+value}]})
  behavior.respond=async()=>output('1')
  await start((await preview({limit:1,reuse:false})).ticket)
  assert.equal((await finish()).state,'complete')
  const entry=JSON.parse(readFileSync(join(root,'office/memory/private/worker-monitor.json'),'utf8')).items[0]
  const probe={task:'T001',folder:entry.folder,approved:true}
  assert.equal((await post('/ci-check',probe)).statusCode,409)
  assert.equal((await post('/ci-check',{...probe,approved:false})).statusCode,403)
  assert.equal((await post('/ci-check',{...probe,folder:'stale'})).statusCode,403)
  const options={model:'review',focus:'T001',rework:true,externalReview:true,claudeLimit:3}
  assert.equal((await post('/preview',options)).statusCode,400)
  revise(data=>{data.tasks[0].ci={repo:'owner/monitor',digest:fingerprint(entry),status:'failed',
    run:321,sha:'a'.repeat(40),attempt:1,action:'rework',failure:diagnose('error TS2322: synthetic')}})
  assert.equal((await get()).items[0].ciCode,'frontend-compile')
  const failedItem=(await get()).items[0]
  assert.equal(failedItem.ciCheck,true)
  assert.equal(failedItem.ciRepair,true)
  assert.equal(failedItem.ciLink,'https://github.com/owner/monitor/actions/runs/321')
  const {checkTracked}=await import(pathToFileURL(join(root,'scripts/delivery-ci.mjs')).href)
  await assert.rejects(checkTracked('monitor','T001',entry.folder,async input=>{
    revise(data=>{data.tasks[0].ci.attempt=2})
    return {...input.t.ci,run:322,status:'passed'}
  }),/Delivery changed/)
  assert.equal(flow.board().tasks[0].ci.run,321)
  const refreshed=await checkTracked('monitor','T001',entry.folder,async input=>({...input.t.ci,run:322}))
  assert.equal(refreshed.status,'failed')
  assert.equal((await get()).items[0].ciLink,'https://github.com/owner/monitor/actions/runs/322')
  const plan=async changes=>(await post('/preview',{...options,...changes})).json()
  assert.equal((await plan({claudeLimit:2})).queue.length,0)
  const first=await plan()
  assert.deepEqual(first.queue.map(r=>r.provider),['sonnet','agy:demo','sonnet'])
  process.env.AI_COMPANY_ENABLE_AGY='0'
  assert.equal((await start(first.ticket)).statusCode,412)
  assert.equal((await plan()).queue.length,0)
  assert.equal(calls.length,1)
  process.env.AI_COMPANY_ENABLE_AGY='1'
  behavior.respond=async input=>input.startsWith('Role: frontend-developer')?output('true'):{verdict:'approve',finding:'Reviewed new mapping.'}
  assert.equal((await start((await plan()).ticket)).statusCode,202)
  const done=await finish()
  assert.equal(done.state,'complete',done.error)
  assert.equal(reviews.length,1)
  assert.match(reviews[0],/^Role: code-reviewer/)
  assert.match(reviews[0],/ready: boolean = true/)
  assert.equal(calls.length,3)
  await reopen()
  const item=(await get()).items[0]
  assert.deepEqual(item.votes.map(v=>v.provider),['agy:demo','sonnet'])
  assert.equal(item.ci,'pending')
  assert.equal(item.ciCode,undefined)
  assert.equal(item.ciLink,undefined)
  assert.equal(item.ciRepair,false)
  assert.equal((await post('/accept',{task:item.id,folder:item.folder,approved:true})).statusCode,409)
})

test('reviewed SQL files require passing evidence for this exact revision and a supplied baseline',async t=>{
  const {flow,behavior,preview,start,finish,post,root,get}=await fixture(t)
  const load=file=>import(pathToFileURL(join(root,file)).href)
  const {snapshot}=await load('scripts/project-ci.mjs')
  const {fingerprint,journal,migrationPaths}=await load('apps/api/src/sql-evidence.mjs')
  const repo='https://github.com/owner/monitor'
  flow.reviseTasks(data=>{
    data.tasks[0].owner='database-engineer'
    data.tasks[0].status='todo'
    data.projects[0].repo=repo
  },{before(){},after(){}})
  behavior.respond=async()=>({summary:'Unexecuted',files:migrationPaths.map(path=>({path,content:'-- fake'}))})
  await start((await preview({limit:1,reuse:false})).ticket)
  const delivery=(await finish()).items[0]
  assert.throws(()=>snapshot('monitor','T001',false),/reviewers/)
  behavior.respond=async()=>({verdict:'approve',finding:'Reviewed the files.'})
  const p=(await post('/preview',{model:'review',focus:'T001',claudeLimit:2,rework:false})).json()
  await start(p.ticket)
  await finish()
  const accept=async()=>(await post('/accept',{task:delivery.id,folder:delivery.folder,approved:true})).statusCode
  assert.equal(await accept(),409)
  const {entry,files}=snapshot('monitor','T001',false)
  assert.equal(Object.keys(files).length,8)
  const baselineDir=join(root,'projects/monitor/db')
  mkdirSync(baselineDir)
  writeFileSync(join(baselineDir,'001.sql'),files['db/001.sql'])
  assert.throws(()=>snapshot('monitor','T001',true),/project baseline/)
  writeFileSync(join(baselineDir,'001.sql'),'CREATE TABLE dbo.Project (Id INT PRIMARY KEY, Name nvarchar(80));')
  assert.match(snapshot('monitor','T001',true).files['db/001.sql'],/nvarchar/)
  assert.ok(!Object.keys(files).some(p=>p.includes('private')))
  const write=(baseline,digest)=>writeFileSync(join(root,journal('monitor',entry)),JSON.stringify({
    repo,sha:'d'.repeat(40),digest,run:123,result:'success',baseline}))
  write('synthetic',fingerprint(entry))
  assert.equal((await get()).items[0].sql.status,'smoke')
  assert.equal(await accept(),409)
  write('verified','stale')
  assert.equal(await accept(),409)
  write('verified',fingerprint(entry))
  assert.equal(await accept(),200)
})

test('focused additions preserve files, require new reviews and reserve failed calls across restart',async t=>{
  const {flow,root,behavior,preview,start,finish,post,get,reopen,calls}=await fixture(t)
  flow.reviseTasks(data=>{
    Object.assign(data.tasks[0],{owner:'frontend-developer',status:'todo',title:'Implement React frontend'})
  },{before(){},after(){}})
  const initial=Array.from({length:6},(_,i)=>({path:'src/part'+i+'.js',content:'export const n = '+i}))
  behavior.respond=async()=>({summary:'First draft',files:initial})
  await start((await preview({limit:1,reuse:false})).ticket)
  const first=(await finish()).items[0]
  const spec={goal:'Add duration chart',paths:['src/Duration.jsx']}
  const opts={model:'review',focus:'T001',rework:false,claudeLimit:1,extend:spec}
  const plan=async changes=>post('/preview',{...opts,...changes})
  for(const path of ['src/PART0.js','src/part1.js/file.ts','../test.js','db/test.sql','.env']){
    assert.equal((await plan({extend:{...spec,paths:[path]}})).statusCode,400,path)
  }
  assert.equal((await plan({rework:true})).statusCode,400)
  assert.equal((await plan({claudeLimit:0})).json().queue.length,0)
  const ticket=(await plan()).json()
  assert.deepEqual(ticket.queue.map(q=>q.provider),['sonnet'])
  assert.deepEqual(ticket.queue[0].extend,spec)
  assert.equal((await post('/start',{ticket:ticket.ticket,consent:false})).statusCode,403)
  assert.equal(calls.length,1)
  behavior.respond=async()=>({summary:'Duration',files:[{path:spec.paths[0],content:'export const Duration = () => null'}]})
  assert.equal((await start(ticket.ticket)).statusCode,202)
  const saved=await finish()
  assert.equal(saved.state,'complete',saved.error)
  assert.equal(saved.calls,1)
  assert.match(calls.at(-1),/Add duration chart/)
  assert.match(calls.at(-1),/src\/part5.js/)
  const item=saved.items[0]
  assert.notEqual(item.folder,first.folder)
  assert.equal(item.extensionAttempts,1)
  assert.equal(item.files.length,7)
  assert.equal(item.revisions,0)
  assert.equal((await post('/accept',{task:'T001',folder:item.folder,approved:true})).statusCode,409)
  for(const f of initial)for(const folder of [item.folder,first.folder])
    assert.equal(readFileSync(join(root,folder,f.path),'utf8'),f.content)
  await reopen()
  const next={extend:{goal:'Add filter',paths:['src/Filter.jsx']}}
  behavior.respond=async()=>({summary:'Wrong path',files:[initial[0]]})
  await start((await plan(next)).json().ticket)
  const failed=await finish()
  assert.equal(failed.state,'failed')
  assert.equal(failed.items[0].folder,item.folder)
  await reopen()
  const blocked=(await plan(next)).json()
  assert.equal(blocked.queue.length,0)
  assert.equal(blocked.blocked[0].reason,'extensionLimit')
  assert.equal(calls.length,3)
  assert.equal((await get()).items[0].extensionAttempts,2)
  assert.equal(flow.board().tasks[0].status,'waiting')
})

test('changed upstream SRS blocks QA before dispatch even when the direct input is intact',async t=>{
  const {root,calls,preview,start,finish,flow,reopen}=await fixture(t)
  const batch=await preview({limit:2})
  assert.deepEqual(batch.queue.map(x=>x.id),['T001','T002'])
  assert.equal((await start(batch.ticket)).statusCode,202)
  const first=await finish()
  assert.equal(first.state,'complete',first.error)
  assert.equal(calls.length,1)
  await reopen()
  const qa=await preview()
  assert.deepEqual(qa.queue.map(x=>x.id),['T003'])
  writeFileSync(join(root,first.items[0].folder,'SRS.md'),'changed upstream')
  assert.equal((await start(qa.ticket)).statusCode,202)
  const result=await finish()
  assert.equal(result.state,'failed')
  assert.equal(result.error,'modified')
  assert.equal(result.calls,0)
  assert.equal(calls.length,1)
  assert.equal(result.items.length,2)
  assert.equal(flow.board().tasks.find(x=>x.id==='T003').status,'todo')
})

test('owner can add an optional QA review and must keep it after a vote',async t=>{
  const {flow,calls,get,post,start,finish,preview,behavior}=await fixture(t)
  const run=async options=>{
    const p=await preview(options)
    assert.equal((await start(p.ticket)).statusCode,202)
    return {plan:p,state:await finish()}
  }
  await run({drafts:false,limit:1})
  const accept=item=>post('/accept',{task:item.id,folder:item.folder,approved:true})
  const item=async id=>(await get()).items.find(e=>e.id===id)
  assert.equal((await accept(await item('T001'))).statusCode,200)
  await run({drafts:false,limit:1})
  let code=await item('T002')
  assert.deepEqual([code.required,code.optional],[['code-reviewer'],['qa-engineer']])
  const extra=(on,body={})=>post('/extra-review',{task:'T002',folder:code.folder,on,...body})
  const before=calls.length
  assert.equal((await extra(true,{folder:'projects/other'})).statusCode,403)
  assert.equal((await extra('yes')).statusCode,400)
  assert.equal((await extra(true)).statusCode,200)
  assert.deepEqual((await item('T002')).required,['code-reviewer','qa-engineer'])
  assert.equal((await extra(false)).statusCode,200)
  assert.deepEqual((await item('T002')).required,['code-reviewer'])
  assert.equal((await extra(true)).statusCode,200)
  assert.equal(calls.length,before)
  behavior.respond=async input=>input.startsWith('Role: code-reviewer')?'APPROVE\nMatches the criteria.':'CHANGES_REQUESTED\nThe error state is missing.'
  const review=async()=>{
    const p=(await post('/preview',{model:'review',rework:false,claudeLimit:2,focus:'T002'})).json()
    await start(p.ticket)
    await finish()
    return p.queue.map(row=>row.owner)
  }
  assert.deepEqual(await review(),['code-reviewer','qa-engineer'])
  assert.equal((await extra(false)).statusCode,409)
  assert.equal((await accept(await item('T002'))).statusCode,409)
  assert.equal(flow.board().tasks[1].status,'waiting')
})

test('one code review is enough before the following test task',async t=>{
  const {flow,get,post,start,finish,preview,behavior}=await fixture(t)
  const run=async options=>{const p=await preview(options);await start(p.ticket);return finish()}
  const item=async id=>(await get()).items.find(e=>e.id===id)
  const accept=async id=>{const e=await item(id);return (await post('/accept',{task:id,folder:e.folder,approved:true})).statusCode}
  await run({drafts:false,limit:1})
  assert.equal(await accept('T001'),200)
  await run({drafts:false,limit:1})
  assert.equal(await accept('T002'),409)
  const respond=behavior.respond
  behavior.respond=async()=>'APPROVE\nMatches the criteria.'
  const p=(await post('/preview',{model:'review',rework:false,claudeLimit:2})).json()
  assert.deepEqual(p.queue.map(row=>row.owner),['code-reviewer'])
  await start(p.ticket);await finish()
  assert.equal(await accept('T002'),200)
  behavior.respond=respond
  await run({drafts:false,limit:1})
  assert.deepEqual((await item('T003')).required,[])
  assert.equal(await accept('T003'),200)
  assert.ok(flow.board().tasks.every(row=>row.status==='done'))
})
