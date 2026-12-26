import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import fs,{cpSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {hostname} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import child from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'
import {checksKey,dropped} from '../apps/api/src/acceptance.mjs'
import {checkId} from '../apps/api/src/checks.mjs'
import {parseFiles} from '../apps/api/src/artifacts.mjs'
import {askedOf,wished} from '../apps/api/src/reviews.mjs'
import {apart,assess,reserved,underway} from '../apps/api/src/mandate.mjs'

const doc=(role)=>({summary:'Draft from '+role,files:[{path:'docs/'+role+'.md',content:'# '+role+'\n\nVersion 1'}]})
const plain=[['business-analyst',[]],['ui-ux-designer',['T001']],['technical-writer',['T002']]]

async function fixture(t,rows=plain,{brief='Team lunch list',repo,readBuild,githubTools,options={},together=2,dinner=[]}={}){
  const root=mkdtempSync(path('mandate-'))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close();await delay(30)}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const file of ['apps/api/src','packages/memory','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])
    cpSync(path(file),join(root,file),{recursive:true})
  if(together!==2)writeFileSync(join(root,'office/company.json'),JSON.stringify({...JSON.parse(readFileSync(path('office/company.json'),'utf8')),maxConcurrentTasks:together}))
  mkdirSync(join(root,'office/board'))
  const tasks=rows.map(([owner,after,title,maker],i)=>({...(maker?{maker}:{}),id:'T00'+(i+1),project:'lunch',owner,title:title??'Lunch part '+(i+1),status:'todo',after,
    route:'claude-standard',modelId:'sonnet',acceptance:'Covers the lunch list',rationale:'Testing'}))
  // A second project of the same Office.
  dinner.forEach(([owner,after,title],i)=>tasks.push({id:'T05'+i,project:'dinner',owner,title,status:'todo',after,route:'claude-standard',modelId:'sonnet',acceptance:'Covers the dinner list',rationale:'Testing'}))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:'lunch',brief,...(repo?{repo}:{})},...(dinner.length?[{id:'dinner',brief:'Team dinner list'}]:[])],tasks}))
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
  const behavior={
    review:()=>'APPROVE\nMeets the criterion',
    // Without a browser on this computer nothing is known about a check.
    trial:()=>({}),
    draft:role=>doc(role),
    fix:(input,role)=>({summary:'Revised',files:[{path:'docs/'+role+'.md',content:'# '+role+'\n\nRevised'}]})
  }
  const executeClaude=async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    const role=input.match(/Role: ([a-z-]+)/)?.[1]
    const kind=input.includes('First line exactly APPROVE')?'review':/Revise the entire delivery/.test(input)?'fix':'draft'
    calls.push({role,kind,input})
    const value=await behavior[kind](kind==='draft'?role:input,role)
    return {type:'result',subtype:'success',is_error:false,result:typeof value==='string'?value:JSON.stringify(value)}
  }
  const {buildApi}=await load('apps/api/src/server.mjs')
  const open=()=>buildApi({token,executeClaude,readBuild,githubTools,mandateOptions:{interval:10,...options},workshop:{browser:()=>'/browser',trial:async input=>behavior.trial(input)}})
  api=open()
  const url='/v1/worker/lunch'
  const get=async(id='lunch')=>(await api.inject({method:'GET',url:'/v1/worker/'+id,headers})).json()
  const post=(route,payload,id='lunch')=>api.inject({method:'POST',url:'/v1/worker/'+id+route,headers,payload})
  const act=payload=>post('/mandate',payload)
  const start=async(extra={})=>act({action:'start',requests:30,antigravity:false,opus:false,scope:(await get()).mandate.offer.scope,consent:true,...extra})
  const until=async(ok,label='state')=>{
    for(let i=0;i<400;i++){const state=await get();if(ok(state))return state;await delay(10)}
    const state=await get()
    throw Error('No '+label+': '+JSON.stringify([state.state,state.error,state.issues,state.mandate]))
  }
  const rest=()=>until(s=>!s.occupied&&s.mandate.phase!=='working','rest')
  const connect=mode=>api.inject({method:'POST',url:'/v1/github',headers,payload:{mode}})
  return {connect,root,flow,calls,behavior,get,post,act,start,until,rest,url,headers,page:url=>api.page(url),
    task:id=>flow.board().tasks.find(t=>t.id===id),
    reopen:async between=>{await api.close();await between?.();api=open()}}
}

test('one approval carries ordinary documents from draft to independent review and acceptance',async t=>{
  const {start,until,calls,task,get}=await fixture(t)
  assert.equal((await get()).mandate.state,'none')
  assert.equal(calls.length,0)
  assert.equal((await start({consent:false})).statusCode,403)
  assert.equal((await start({scope:'"old"'})).statusCode,412)
  assert.equal((await start({requests:31})).statusCode,400)
  assert.equal((await start()).statusCode,200)
  const end=await until(s=>s.mandate.state==='finished')
  assert.equal(end.mandate.used,calls.length)
  assert.deepEqual(calls.map(c=>c.kind+' '+c.role),['draft business-analyst','review qa-engineer','draft ui-ux-designer','review frontend-developer','draft technical-writer','review code-reviewer'])
  for(const id of ['T001','T002','T003']){
    assert.equal(task(id).status,'done')
    assert.match(task(id).result,/^Orchestrator accepted projects\//)
  }
  assert.deepEqual(end.mandate.log.map(e=>e.kind),['start',...Array(3).fill(['draft','review','accept']).flat(),'finish'])
  assert.deepEqual(end.mandate.log.find(e=>e.kind==='accept').by,[{role:'qa-engineer',provider:'sonnet'}])
})

test('the record keeps how long the team worked, without the time that it waited',async t=>{
  const {root,start,until,rest,act,behavior}=await fixture(t,plain.slice(0,1))
  const record=()=>JSON.parse(readFileSync(join(root,'office/memory/private/mandate-lunch.json'),'utf8'))
  behavior.draft=async role=>{await delay(80);return doc(role)}
  behavior.review=()=>'No clear verdict'
  await start()
  await rest()
  const {worked}=record()
  assert.ok(worked>=80,String(worked))
  await delay(300)
  behavior.review=()=>'APPROVE\nFine'
  assert.equal((await act({action:'retry',task:'T001'})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  const {worked:all,log}=record()
  assert.ok(all>worked&&all<log.at(-1).at-log[0].at-250,JSON.stringify([worked,all,log.at(-1).at-log[0].at]))
})

test('requests and working time belong to the whole project, also after a stop and in a later mandate',async t=>{
  const {root,start,until,act,behavior,calls}=await fixture(t,plain.slice(0,1))
  const file=join(root,'office/memory/private/mandate-lunch.json'),record=()=>JSON.parse(readFileSync(file,'utf8'))
  // The stop has to come before the reply, also on a busy computer.
  behavior.draft=()=>delay(600).then(()=>doc('late'))
  await start()
  await until(()=>calls.length===1)
  await delay(60)
  assert.equal((await act({action:'stop'})).statusCode,200)
  await until(s=>!s.occupied&&!s.mandate.closing)
  const {worked,used}=record()
  assert.ok(worked>=50,String(worked))
  assert.equal((await start({requests:5})).statusCode,200)
  // Nobody knows whether the stopped request was used, so the owner allows another one.
  await until(s=>s.mandate.asks.some(a=>a.kind==='uncertain'))
  assert.equal((await act({action:'retry',task:'T001'})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.deepEqual([record().spent,record().used+used,record().worked>worked],[used,calls.length,true])
  // A record from before this number was kept does not claim one.
  writeFileSync(file,JSON.stringify({...record(),worked:undefined,state:'paused'}))
  behavior.review=()=>'APPROVE\nFine'
  const again=await fixture(t,plain.slice(0,1)),old=join(again.root,'office/memory/private/mandate-lunch.json')
  writeFileSync(old,readFileSync(file))
  await again.start()
  await again.until(s=>s.mandate.state==='finished')
  assert.equal(JSON.parse(readFileSync(old,'utf8')).worked,undefined)
})

test('rejected work is revised, then approached differently, then brought to the owner',async t=>{
  const {start,rest,until,calls,behavior,act,task}=await fixture(t,plain.slice(0,1))
  let version=1
  behavior.review=()=>'CHANGES_REQUESTED\nMissing totals'
  behavior.fix=()=>({summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]})
  behavior.draft=()=>'# SRS\n\nVersion 1'
  await start()
  const stuck=await rest()
  const fixes=calls.filter(c=>c.kind==='fix')
  assert.equal(fixes.length,2)
  assert.doesNotMatch(fixes[0].input,/different approach/)
  assert.match(fixes[1].input,/different approach/)
  assert.equal(stuck.mandate.phase,'owner')
  assert.deepEqual(stuck.mandate.asks.map(a=>[a.task,a.kind]),[['T001','stuck']])
  assert.equal(task('T001').status,'waiting')
  const folder=stuck.items[0].folder
  // The owner cannot be recorded as accepting work that reviewers rejected.
  assert.equal((await act({action:'accept',task:'T001',folder})).statusCode,409)
  behavior.review=()=>'APPROVE\nTotals exist'
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Add a total per day'})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.match(calls.filter(c=>c.kind==='fix').at(-1).input,/Add a total per day/)
})

test('code, technology and sensitive work stay with the owner while other work continues',async t=>{
  const {start,rest,until,act,behavior,task,calls,get}=await fixture(t,[
    ['software-architect',[],'Choose the lunch stack'],
    ['frontend-developer',[],'Lunch page'],
    ['technical-writer',['T002'],'Explain the lunch page'],
    ['technical-writer',['T001'],'Explain the stack'],
    ['technical-writer',[],'Describe payments']
  ])
  behavior.draft=role=>role==='frontend-developer'?{summary:'Page',files:[{path:'web/page.html',content:'<p>Lunch</p>'}]}:
    role==='software-architect'?'# Stack\n\nPlain HTML':doc(role)
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','technology'],['T002','code'],['T005','sensitive']])
  // Reviewed code feeds the next document. An unconfirmed technology choice does not.
  assert.ok(state.items.some(e=>e.id==='T003'&&e.votes.length===1))
  assert.ok(!state.items.some(e=>e.id==='T004'))
  assert.ok(['T001','T002','T003','T005'].every(id=>task(id).status==='waiting'))
  const before=calls.length
  const folder=id=>state.items.find(e=>e.id===id).folder
  assert.equal((await act({action:'accept',task:'T002',folder:'projects/other'})).statusCode,403)
  assert.equal((await act({action:'accept',task:'T002',folder:folder('T002')})).statusCode,200)
  await until(()=>task('T003').status==='done')
  assert.match(task('T002').result,/^Owner accepted /)
  assert.match(task('T003').result,/^Orchestrator accepted /)
  assert.equal(calls.length,before)
  await act({action:'accept',task:'T001',folder:folder('T001')})
  await act({action:'accept',task:'T005',folder:folder('T005')})
  await until(s=>s.mandate.state==='finished')
  assert.equal((await get()).mandate.asks.length,0)
})

test('the request limit is a hard stop and needs the owner to extend it',async t=>{
  const {start,until,calls,act,task}=await fixture(t)
  await start({requests:3})
  const held=await until(s=>s.mandate.state==='paused')
  assert.equal(held.mandate.reason,'requests')
  assert.equal(calls.length,3)
  assert.equal(held.mandate.used,3)
  assert.equal(task('T002').status,'waiting')
  assert.equal((await act({action:'resume',scope:held.mandate.offer.scope})).statusCode,409)
  assert.equal((await act({action:'extend',requests:3})).statusCode,200)
  const end=await until(s=>s.mandate.state==='finished')
  assert.equal(end.mandate.used,6)
  assert.equal(end.mandate.limit,6)
})

test('a changed scope, a restart, expiry and stop all wait for the owner',async t=>{
  let clock=Date.now()
  const {start,until,calls,act,flow,reopen,behavior,get,post}=await fixture(t,plain,{options:{now:()=>clock}})
  let release
  // Two of them may wait at the same time.
  behavior.review=()=>new Promise(resolve=>{const before=release;release=()=>{before?.();resolve('APPROVE\nFine')}})
  await start()
  await until(()=>release)
  flow.addTask('technical-writer','Extra scope','lunch')
  release()
  let state=await until(s=>s.mandate.state==='paused')
  assert.equal(state.mandate.reason,'scope')
  const seen=calls.length
  assert.equal((await act({action:'resume',scope:'"old"'})).statusCode,412)
  release=undefined
  await act({action:'resume',scope:state.mandate.offer.scope})
  await until(()=>release)
  assert.ok(calls.length>seen)
  await act({action:'stop'})
  release()
  state=await until(s=>!s.occupied)
  assert.deepEqual([state.mandate.state,state.mandate.reason],['paused','owner'])
  const stopped=calls.length
  await act({action:'resume',scope:state.mandate.offer.scope})
  await reopen()
  state=await get()
  assert.deepEqual([state.mandate.state,state.mandate.reason],['paused','restart'])
  await delay(60)
  assert.ok(calls.length<=stopped+1)
  clock+=8*86400000
  assert.equal((await get()).mandate.reason,'expired')
  assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,409)
  assert.equal((await post('/mandate',{action:'deploy'})).statusCode,400)
})

test('owner answers during a request are applied after it, and accepted work can be reopened',async t=>{
  const {start,until,act,behavior,task,calls}=await fixture(t,[['business-analyst',[]],['ui-ux-designer',['T001']]])
  let hold,version=1
  behavior.draft=role=>role==='ui-ux-designer'?new Promise(resolve=>{hold=()=>resolve(doc(role))}):'# SRS\n\nVersion 1'
  behavior.fix=(input,role)=>role==='business-analyst'?{summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]}:
    {summary:'Aligned',files:[{path:'docs/ui-ux-designer.md',content:'# Flow\n\nVersion '+(++version)}]}
  await start()
  const state=await until(()=>hold)
  assert.match(task('T001').result,/^Orchestrator accepted /)
  const folder=state.items[0].folder
  const reply=await act({action:'revise',task:'T001',folder,note:'Include Fridays'})
  assert.equal(reply.statusCode,200)
  assert.deepEqual(reply.json().mandate.answers,[{task:'T001',action:'revise'}])
  assert.equal(task('T001').status,'done')
  hold()
  const end=await until(s=>s.mandate.state==='finished')
  assert.ok(calls.some(c=>c.kind==='fix'&&c.role==='business-analyst'&&/Include Fridays/.test(c.input)))
  // The dependent flow was built on the old requirements, so it is refreshed too.
  assert.ok(calls.some(c=>c.kind==='fix'&&c.role==='ui-ux-designer'))
  assert.notEqual(end.items[0].folder,folder)
  // A finished project can still take a correction inside the same mandate.
  assert.equal((await act({action:'revise',task:'T002',folder:end.items[1].folder,note:'Show an empty state'})).statusCode,200)
  await until(s=>s.mandate.state==='finished'&&s.items[1].folder!==end.items[1].folder)
})

test('unreadable reviews and provider failures stop within bounds',async t=>{
  const {start,rest,until,calls,behavior}=await fixture(t,plain.slice(0,1))
  behavior.review=()=>'I think it is good'
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.kind,a.detail]),[['stuck','repeat']])
  assert.equal(calls.filter(c=>c.kind==='review').length,2)
  const second=await fixture(t,plain.slice(0,1))
  second.behavior.draft=()=>{throw Error('down')}
  await second.start()
  const failed=await second.until(s=>!s.occupied&&(s.mandate.phase==='owner'||s.mandate.state==='paused'))
  assert.ok(second.calls.length<=3)
  assert.ok(failed.mandate.log.some(e=>e.kind==='failed'&&e.reason==='provider'))
})

test('a build that ran with a check from outside the Office is shown, and the owner decides',async t=>{
  let outcome=null
  const repo='https://github.com/example/lunch'
  const {start,rest,until,behavior,task,flow,root,act}=await fixture(t,[['frontend-developer',[],'Lunch page']],{repo,
    readBuild:async input=>{
      if(!outcome)throw Error('No completed run')
      return {repo:'example/lunch',run:7,attempt:1,sha:'a'.repeat(40),digest:input.manifest.digest,status:'passed',failure:null}
    }})
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page.html',content:'<p>Lunch</p>'}]})
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['code'])
  const {track}=await import(pathToFileURL(join(root,'scripts/delivery-ci.mjs')).href)
  track('lunch','T001')
  await act({action:'stop'})
  const held=await rest()
  await act({action:'resume',scope:held.mandate.offer.scope})
  await until(s=>s.mandate.phase==='building')
  assert.equal(task('T001').status,'waiting')
  outcome='passed'
  let end=await until(s=>s.mandate.phase==='owner')
  assert.deepEqual([end.mandate.asks.map(a=>a.kind),end.items[0].ci,end.items[0].ciLoose],[['code'],'passed','gate'])
  // An upload by the Office brings its own check. The older pass says nothing about it, so the build is read again.
  const {link}=await import(pathToFileURL(join(root,'scripts/delivery-publish.mjs')).href),live=join(root,'office/memory/private/board.json'),before=readFileSync(live,'utf8')
  link('lunch','T001',{repo,slug:'example/lunch',manifest:{digest:task('T001').ci.digest},files:{'ci/verify.mjs':'check'},sha:'a'.repeat(40)})
  assert.deepEqual([task('T001').ci.status,task('T001').ci.run,task('T001').ci.gate.map(([name])=>name)],['pending',undefined,['ci/verify.mjs']])
  writeFileSync(live,before)
  assert.equal((await act({action:'accept',task:'T001',folder:end.items[0].folder})).statusCode,200)
  end=await until(s=>s.mandate.state==='finished')
  assert.match(task('T001').result,/^Owner accepted /)
  assert.deepEqual(end.mandate.log.filter(e=>['build','built'].includes(e.kind)).map(e=>e.kind),['build','built'])
  assert.equal(flow.board().tasks.length,1)
})

test('words that the owner called a topic of the product do not hold its work back, and other guarded work still waits',async t=>{
  const brief='A lunch page that shows the last deploy'
  const rows=[['technical-writer',[],'Guide to the deploy list'],['technical-writer',[],'Guide to payments'],['technical-writer',[],'Guide to the rollback list']]
  const {start,rest,until,task,get,act,flow}=await fixture(t,rows,{brief}),hooks={before(){},after(){}}
  const before=(await get()).mandate.offer.scope
  // The owner saw only "deploy" when the plan was saved.
  flow.reviseTasks(data=>{for(const x of data.tasks)x.topics=['deploy']},hooks)
  assert.notEqual((await get()).mandate.offer.scope,before)
  await start()
  const state=await rest()
  assert.equal(task('T001').status,'done')
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T002','sensitive'],['T003','sensitive']])
  // A new idea needs a new approval.
  flow.manageProject('lunch','edit',{brief:brief+' and sends it',name:'Lunch'},hooks,ok=>assert.ok(ok))
  const ask=state.mandate.asks[0]
  assert.equal((await act({action:'accept',task:ask.task,folder:ask.folder})).statusCode,200)
  await until(s=>s.mandate.reason==='scope','pause')
})

test('code that only lists a service name does not wait for the owner as payment work',()=>{
  const base={id:'T001',owner:'frontend-developer',title:'Shift page',acceptance:'A problem of checkout-api is listed',after:[],status:'waiting',reason:'Review f'}
  assert.equal(reserved(base,'Shift page'),'sensitive')
  assert.equal(reserved({...base,topics:['checkout-api']},'Shift page with checkout-api'),'')
  assert.equal(reserved({...base,topics:['checkout-api'],title:'Shift page with a login'},'Shift page'),'sensitive')
})

test('small work is never uploaded or shown to the owner before its one independent report is clean',()=>{
  const tasks=[{id:'T001',owner:'frontend-developer',title:'Shift page',acceptance:'Works',after:[],status:'waiting',reason:'Review p'},{id:'T002',owner:'qa-engineer',title:'Test the page',acceptance:'Works',after:['T001'],status:'todo'}]
  const page={id:'T001',folder:'p',files:['index.html'],required:['qa-engineer'],votes:[],workshop:2},report={id:'T002',folder:'r',files:['docs/test.md'],required:[],votes:[],defects:[],checks:[]}
  const next=(items,extra={})=>{
    const written=items.some(i=>i.id==='T002'),{moves,asks}=assess({tasks:tasks.map(t=>t.id==='T002'&&written?{...t,status:'waiting',reason:'Review r'}:t),brief:'Shift page',items,short:true,workshop:true,hub:{mode:'auto'},retries:2,...extra})
    return [...moves.map(m=>m.action+' '+m.task),...asks.map(a=>'ask '+a.kind+' '+a.task)]
  }
  assert.deepEqual(next([page]),['draft T002'])
  assert.deepEqual(next([page,{...report,defects:[{task:'T001',text:'Wrong total'}]}]),['return T002'])
  assert.deepEqual(next([{...page,revisions:1},{...report,stale:true}]),['revise T002'])
  // One correction. The second report that still finds something is a question for the owner.
  assert.deepEqual(next([{...page,revisions:1},{...report,defects:[{task:'T001',text:'Wrong total'}]}]),['ask defects T002'])
  // A report that waits for its own reviewer, or was refused, says nothing about the page yet.
  const doubted={...report,required:['code-reviewer']}
  assert.deepEqual(next([page,doubted]),['review T002'])
  assert.deepEqual(next([page,{...doubted,votes:[{role:'code-reviewer',verdict:'changes'}]}]),['revise T002'])
  // After a stop the page gets the usual reviewers, and an open report of this path still asks the owner.
  const after={...page,required:['code-reviewer','ui-ux-designer'],revisions:1},wrong=[{task:'T001',text:'Wrong total'}]
  assert.deepEqual(next([after,{...report,sole:true,defects:wrong}],{short:false,stopped:true}),['ask defects T002'])
  for(const other of [{...report,sole:true},{...report,defects:wrong},{...report,sole:true,stale:true,defects:wrong}])assert.deepEqual(next([after,other],{short:false,stopped:true}),['review T001'])
  const approved={...page,votes:[{role:'qa-engineer',verdict:'approve'}]}
  assert.deepEqual(next([approved,report]),['publish T001'])
  assert.deepEqual(next([approved,report],{hub:{}}),['ask code T001'])
  assert.deepEqual(next([{...approved,ci:'passed'},report]),['ask look T001'])
  // An approval that was lost is asked for again. It is never assumed.
  assert.deepEqual(next([page,report]),['review T001'])
  // The full path reviews first, and a tester who cannot work brings the owner in.
  assert.deepEqual(next([{...page,required:['code-reviewer']}],{short:false}),['review T001'])
  assert.deepEqual(next([page],{recovery:[{id:'T002',reason:'format',attempts:2}]}),['ask stuck T002'])
})

test('owner-only categories and evidence rules do not depend on reviewers',()=>{
  const base={title:'Lunch',acceptance:'Works',after:[],status:'waiting',reason:'Review f',id:'T001'}
  for(const [owner,kind] of [['security-engineer','access'],['database-engineer','database'],['devops-engineer','operations'],['software-architect','technology'],['cto','technology'],['technical-writer','']])
    assert.equal(reserved({...base,owner},'Lunch'),kind)
  assert.equal(reserved({...base,owner:'technical-writer'},'سيستم فيه بيانات العملاء'),'sensitive')
  assert.equal(reserved({...base,owner:'software-architect',title:'API contract'},'Lunch'),'')
  for(const title of ['Choose the API framework','اختيار تقنية الواجهة','Rapid stack choice','Compare contract vendors'])
    assert.equal(reserved({...base,owner:'software-architect',title},'Lunch'),'technology')
  const item={id:'T001',folder:'f',files:['a.md'],required:[],votes:[{role:'code-reviewer',verdict:'approve'}]}
  const one=(task,change={})=>assess({tasks:[{...base,owner:'technical-writer',...task}],brief:'Lunch',items:[{...item,...change}],retries:2})
  assert.equal(one({}).moves[0].action,'accept')
  assert.equal(one({},{votes:[]}).asks[0].kind,'evidence')
  assert.equal(one({acceptance:''}).asks[0].kind,'criteria')
  assert.equal(one({},{files:['a.md','b.js']}).asks[0].kind,'code')
  assert.equal(one({owner:'backend-developer'}).asks[0].kind,'code')
  assert.equal(one({},{files:['a.js'],ci:'passed'}).moves[0].action,'accept')
  assert.equal(one({},{sql:{status:'missing'}}).asks[0].kind,'sql')
  assert.equal(one({reason:'Paused by owner'}).asks[0].kind,'held')
})

test('a guide or a test report about protected work waits for the owner like its code, and an ordinary one does not',async t=>{
  const gate=(owner,title,acceptance='Covers the lunch list')=>reserved({id:'T001',owner,title,acceptance,after:[]},'Team lunch list')
  // One subject has one answer, whoever delivers it.
  for(const title of ['The sign-in page','The registration page','User roles','Salaries of the team','Medical records','The checkout','صفحة تسجيل الدخول','صلاحيات الفريق','كشف المرتبات','سجلات المرضى','فواتير الشهر'])
    for(const owner of ['frontend-developer','technical-writer','qa-engineer','code-reviewer','business-analyst','project-manager','ui-ux-designer'])assert.equal(gate(owner,title),'sensitive',owner+': '+title)
  // The acceptance counts too.
  assert.equal(gate('qa-engineer','Test the page','A wrong name at the login shows a message'),'sensitive')
  assert.equal(gate('technical-writer','دليل الصفحة','يشرح حفظ البيانات الشخصية'),'sensitive')
  for(const [owner,title] of [['technical-writer','Guide to the lunch list'],['technical-writer','دليل قايمة الغدا'],['qa-engineer','Test the lunch page'],['qa-engineer','اختبار صفحة الغدا']])assert.equal(gate(owner,title),'',title)
  // A report says these words about any page. In a guide or in code they mean access.
  const usual='Each button has a role and a name, each note shows its author, or its authors when it is co-authored, and one session can save two notes'
  for(const title of ['Test the lunch page','Test the admin screen','Test the admin page, the admin panel and the admin dashboard','اختبار تاريخ الصلاحية','اختبار تاريخ صلاحية المنتج','اختبار تواريخ انتهاء صلاحية المنتجات','اختبار تنبيه انتهاء الصلاحية','اختبار المنتجات منتهية الصلاحية'])
    for(const owner of ['qa-engineer','code-reviewer'])assert.equal(gate(owner,title,usual),'',owner+': '+title)
  for(const owner of ['frontend-developer','technical-writer'])assert.equal(gate(owner,'The lunch page',usual),'sensitive',owner)
  // They count again where they name what the report is about.
  for(const title of ['Test the roles of the team','Test session expiry','Test what an administrator may delete','اختبار صلاحية المدير','اختبار الصلاحية المطلوبة للحذف','اختبار انتهاء صلاحية الجلسة'])assert.equal(gate('qa-engineer',title,usual),'sensitive',title)

  const {start,rest,until,act,task}=await fixture(t,[['technical-writer',[],'Guide to sign in'],['technical-writer',[],'دليل المرتبات'],['technical-writer',[],'دليل قايمة الغدا'],
    ['qa-engineer',[],'Test the sign-in page'],['qa-engineer',[],'اختبار كشف المرتبات'],['qa-engineer',[],'Test the lunch page'],['qa-engineer',[],'اختبار صفحة الغدا']])
  await start()
  const {asks}=(await rest()).mandate
  assert.deepEqual(asks.map(a=>[a.task,a.kind]),['T001','T002','T004','T005'].map(id=>[id,'sensitive']))
  for(const id of ['T003','T006','T007'])assert.match(task(id).result,/^Orchestrator accepted /,id)
  for(const ask of asks)assert.equal((await act({action:'accept',task:ask.task,folder:ask.folder})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.match(task('T001').result,/^Owner accepted /)
})

// The same sentence for the code, its guide and its test.
const answers=(title,acceptance='Works on a phone')=>['frontend-developer','technical-writer','qa-engineer'].map(owner=>reserved({id:'T001',owner,title,acceptance,after:[]},'Lunch')||'free').join(' ')
const waits='sensitive sensitive sensitive',goes='free free free'

test('every form of a protected word holds the work, in Arabic and in English',()=>{
  for(const title of [
    'Guide to signing in','Logging in with a phone','The nurse signs in with a code','The page shows who is logged in','Only logged-in users can add a note','Stay signed in','Users log into the page with a code','Signing into the app','Guide to signing up','Users sign up with a phone','Users signed up this week','Sign in','Log-in page','The list of failed logins','Number of sign-ins a day',
    'After logging in the user sees the list','Users who logged in this week','Users who logged in the last 7 days','The user is logged in his account',
    'Guide to signing in the app','The app logs in the user automatically','The server signs in the customer with a code','When a customer signs in the menu shows the points','A user who is logged in the site sees the prices','Sign the user in with a code','Sign back in with your phone','Keep me logged in this browser','Stay logged in the app','The nurse logged in the app sees her shifts',
    'ضيف صفحة دخول للمطبخ','صفحة الدخول','صفحه دخول','شاشة دخول للموظفين','فورم دخول','زرار الدخول','عايز دخول للموظفين','دخول المستخدمين','الدخول بكود','دخول بالإيميل','صفحة دخول عربي وإنجليزي','صفحة دخول عربية وإنجليزية','صفحة دخول منتجين','يدخل على حسابه','كل عامل يدخل حسابه','يوزر لكل موظف','اعمل يوزرات للموظفين','يخش بحسابه','محدش يخش من غير كود','لازم يدخل الأول بحسابه','يدخل الموظف بالكود','صفحة تسجيل العملاء','تسجيل الدخول مجاني','بوابة دخول المدارس','العميل يدخل برقمه طلباته تظهر','يدخل بحسابه','بيدخل بالموبايل','محدش يدخل غير بحساب','ضيف لوجن','صفحة اللوجين','لوج-ان','الرقم السري','البرمشن بتاع كل واحد','صفحة التسجيل','تسجيل مستخدم جديد','شاشة دخول البضاعة ودخول الموظفين',
    'ضيف صفحة دُخول للمطبخ','صفحة الدُّخُولِ','صـفـحـة دخـــول','ال\u200fد\u200cخول','صـلاحيات الفريق','فعل التحقق بخطوتين','التحقق الثنائي','اعمل تسجيل خروج لكل الأجهزة','تسجيل الخروج','خروج من كل الأجهزة','اقفل الجلسات المفتوحة','ضيف صفحة تسجيل حساب','ضيف تسجيل بالبصمة','الموظف يسجل بالإيميل','ضيف تسجيل برقم الموبايل','خلي الموظف يخش بالـ PIN','يفتح الدرج بالـ pin','الموظف يكتب الـ PIN','نسي الـ PIN','ضيف تسجيل بالـ OTP','كود OTP على الموبايل',
    'Log out of all devices','The sign-out button','Add two-step verification','Send an OTP','Enter your PIN','A 4-digit PIN for each waiter','Unlock the till with a PIN code',
    'تسجيل الدخول بالموبايل','المستخدم بيسجل دخوله بكود','سجّل الدخول','سجل دخولك بالموبايل','سجلوا الدخول','يسجل الموظف دخوله','لو سجلت دخول','لوج ان بالموبايل','بعد ما يسجل دخول المستخدم يشوف طلباته','يسجل دخول الموقع برقمه','اللي مسجلين دخول بس يشوفوا القايمة',
    'Guide for admins','Only administrators can delete a note','دليل الأدمن','الأدمن بس يقدر يمسح ملاحظة',
    'دليل تغيير كلمة السر','تغيير كلمة المرور','يدخل برقمه وبكلمة السر','نسي كلمة سره','تغيير الباسورد','باس وورد جديد','Guide to changing the password',
    'دليل إنشاء حساب','انشاء حسابات الموظفين','المستخدم ينشئ حسابًا','عمل حساب جديد','فتح حساب لكل عضو','يعمل حساب للموظف','دليل عمل حساب العميل','Create your own account','Create a customer account','Set up your account','An account is created for you','يعمل حساب بالإيميل','Make an account for each member','حساب المستخدم','Guide to creating an account','Create a new account','A user account'
  ])assert.equal(answers(title),waits,title)
  // These hold no such word, or use one of them to write something down.
  for(const title of [
    'Every change is logged in the list','Errors are logged in the console','Each visit is logged in its row','All visits are logged in one table','Changes are logged into a file','The hours are logged in the time sheet','Every change is logged in history','Temperatures are logged in real time','Reading logs in order of date','Visits are logged in Google Sheets','Show logs in the sidebar','Vital signs in the chart','What the user logged in the list stays there','Road signs in the picture have alt text','The logs in the page','The contract is signed in Cairo','The form is signed in the office','The contract is signed on Monday',
    'حساب الإجمالي','يعمل حساب الشاشات الصغيرة','يعمل حساب مصاريف الشحن','فتح حساب الطاولة','يسجل دخول أصناف جديدة','كلمة البحث','السر في الوصفة','كل تغيير بيتسجل في القايمة','أمين المخزن يسجل دخول البضاعة','إنشاء قايمة جديدة',
    'شاشة دخول البضاعة','صفحة دخول وخروج المنتجات','حركة دخول العربيات','دخول وخروج السيارات','دخول المواد الخام','استلام ودخول البضاعة','إذن لدخول البضاعة','عروض دخول المدارس','مع دخول رمضان','الدخول مجاني','الموقع يبقى يوزر فريندلي','تحسين تجربة اليوزر','تسجيل العملات','دُخول البضاعة','سعر تذكرة الدُخول','تسجيل المبيعَات','تسجيل خروج البضاعة','أمين المخزن يسجل خروج المنتجات','تسجيل حساب الطاولة','تسجيل حساب المصاريف','تسجيل المبيعات بالكود','تسجيل برقم الطلب','حط pin على الخريطة','افتح الـ pin على الخريطة','Put a pin on the map','Change the pin colour','Show the pins of each branch','الطلب في خطوتين','حجز الجلسات','صور الجلسات المفتوحة للمطعم','إلغاء جلسة الحجز','تسجيل خروج الطلبات من المطبخ','A two-step order form','المتحف مفتوح لحد الخروج','الزبون يدخل برقم الطاولة','يدخل حساب المصاريف','سعر تذكرة الدخول','رسوم الدخول','مدخل البيانات','الدخل الشهري','دخل الفرع بالجنيه','يدخل رقم الطاولة','الصفحة بتدخل في الموضوع','تسجيل المبيعات','صفحة تسجيل المصاريف','المدخلات والمخرجات','مدخل العمارة','برنامج اليوم'
  ])assert.equal(answers(title),goes,title)
  // A report may still name the screen of the admins.
  for(const title of ['Test the admins page','اختبار شاشة الأدمن'])assert.equal(answers(title),'sensitive sensitive free',title)
})

test('an ordinary sentence that only looks protected holds no work, and its protected neighbour still does',()=>{
  for(const title of [
    'The total shows a minus sign in red','A warning sign on the page','A plus sign in the corner','The change log in the page','The error log in the console',
    'The author of each note','Each note shows its author and the time','Filter the notes by author','A list with the author of each note',
    'تاريخ انتهاء الصلاحية','كل منتج بيظهر معاه تاريخ انتهاء الصلاحية','يعرض تاريخ انتهاء صلاحية كل منتج','عرض تاريخ الصلاحية لكل منتج','تواريخ انتهاء صلاحية المنتجات','المنتجات منتهية الصلاحية'
  ])assert.equal(answers(title),goes,title)
  // The end of a title and the start of an acceptance are no phrase.
  assert.equal(answers('Show the author of each note','Nobody else sees the pin button'),'sensitive sensitive free')
  assert.equal(answers('Page with a warning sign','On a phone the sign stays visible'),goes)
  for(const title of [
    'Sign in on the page','Log in the system with a code','The sign in button in red','Registration plus sign in the header','Show the warning sign in page','Each day 30 percent sign in every morning',
    'The minus sign in red and the salaries','Authorised staff','The change log in the page of the admins','صلاحية المدير','تاريخ انتهاء الصلاحية وصلاحية الحذف','Only 40 percent sign in the app','After an update log in the app','Staff can change log in the settings','Each update log in the user again','Press the plus sign on the card to sign the guest in'
  ])assert.equal(answers(title),waits,title)
  // Who may do something, and what ends besides a product, still count in code and guides. Reports never waited for these.
  for(const title of ['Only the author can delete a note','A note can be deleted by its author','Restrict editing to the author','Show the delete button to the author','Authors manage their posts','Let each author update a recipe','The post is editable by its author','Who may delete a note: the author','Show the author of each note a pin button','Confirm the author of every comment with an email code','Show the author of each note. Only that person can delete it','Set the author name from the cookie','حدد تاريخ الصلاحية لكل ممرضة','كود التفعيل وتاريخ انتهاء الصلاحية','حدد للموظف تاريخ انتهاء الصلاحية','The author of the note can edit it','Guide for authors','Each author sees his notes','Show each author all their posts','Show each author all posts','Each user sees posts by author','تعديل تاريخ انتهاء صلاحية المنتجات للأمين بس','يظهر تاريخ الصلاحية مع اسم المستخدم','تاريخ انتهاء صلاحية الجلسة','تاريخ انتهاء صلاحية المستخدم','رقم الكارت وتاريخ انتهاء الصلاحية','تاريخ انتهاء الصلاحية لكل موظف'])
    assert.equal(answers(title),'sensitive sensitive free',title)
})

test('a second provider reviews Claude work when the owner allowed it, but never risky work',async t=>{
  const {root,start,until,act,rest,behavior}=await fixture(t,[['technical-writer',[],'Lunch guide'],['technical-writer',[],'Describe payments'],['business-analyst',[],'Lunch rules']])
  const exe=join(root,process.platform==='win32'?'agy.exe':'agy')
  writeFileSync(exe,'mock')
  Object.assign(process.env,{AI_COMPANY_AGY_PATH:exe,AI_COMPANY_AGY_MODEL:'Test Model',AI_COMPANY_ENABLE_AGY:'1'})
  delete process.env.AI_COMPANY_AGY_HOLD
  const seen=[]
  let version=0
  t.mock.method(child,'execFile',(file,args,opts,cb)=>({stdin:{on(){},end(input){
    if(args[0]==='login')return cb(null,'')
    const message=JSON.parse(input).message.content
    const review=message.includes('First line exactly APPROVE')
    seen.push(review?'review':/Revise the entire/.test(message)?'fix':'draft')
    cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'step_update',step_update:{step_type:'agent_response'}},
      {event:'result',result:{status:'SUCCESS',num_turns:1,response:review?'APPROVE\nFine':JSON.stringify({summary:'Guide',files:[{path:'docs/guide.md',content:'# Guide\n\nVersion '+(++version)}]})}}].map(r=>JSON.stringify(r)).join('\n'))
  }}}))
  syncBuiltinESMExports()
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
  // An ordinary project note does not close the project to Google.
  writeFileSync(join(root,'office/memory/private/context-lunch.json'),JSON.stringify([{id:'zone',scope:'project',project:'lunch',approved:true,priority:1,
    summary:'Use Cairo time',correction:{source:'decision-01',approvedBy:'owner',approvedOn:'2020-01-01',expiresOn:'2099-01-01',deleteApproval:'pending'}}]))
  await start({antigravity:true})
  let state=await rest()
  const own=state.items.find(e=>e.id==='T001'),risky=state.items.find(e=>e.id==='T002')
  // Antigravity wrote the guide, so Claude reviewed it.
  assert.equal(own.provider,'agy:Test Model')
  assert.deepEqual(own.votes.map(v=>v.provider),['sonnet'])
  assert.deepEqual(risky.votes.map(v=>v.provider),['sonnet'])
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T002','sensitive']])
  // Claude wrote the rules, so Antigravity reviewed them.
  assert.deepEqual(state.items.find(e=>e.id==='T003').votes.map(v=>v.provider),['agy:Test Model'])
  assert.deepEqual(seen,['draft','review'])
  assert.deepEqual(state.mandate.log.filter(e=>e.kind==='draft').map(e=>[e.task,e.reason]),[['T001','role'],['T002','private'],['T003','role']])
  // The author corrects its own work, and Claude checks it again.
  await act({action:'accept',task:'T002',folder:risky.folder})
  await until(s=>s.mandate.state==='finished')
  await act({action:'revise',task:'T001',folder:own.folder,note:'Add an empty state'})
  state=await until(s=>s.mandate.state==='finished'&&s.items.find(e=>e.id==='T001').folder!==own.folder)
  assert.deepEqual(state.items.find(e=>e.id==='T001').votes.map(v=>v.provider),['sonnet'])
  assert.equal(state.items.find(e=>e.id==='T001').provider,'agy:Test Model')
  assert.deepEqual(seen,['draft','review','fix'])
  // A private note about the correction stays with Claude.
  const rules=state.items.find(e=>e.id==='T003').folder
  await act({action:'revise',task:'T003',folder:rules,note:'The payroll figures are wrong'})
  // The request made this work sensitive, so its new version ends with the owner too.
  state=await until(s=>s.mandate.asks?.some(a=>a.task==='T003'&&a.kind==='sensitive'&&a.folder!==rules))
  assert.equal((await act({action:'accept',task:'T003',folder:state.mandate.asks[0].folder})).statusCode,200)
  state=await until(s=>s.mandate.state==='finished')
  assert.deepEqual(state.items.find(e=>e.id==='T003').votes.map(v=>v.provider),['sonnet'])
  assert.deepEqual(seen,['draft','review','fix'])
  // Work that a request made private stays private after that request left the list, whoever wrote it first.
  const file=join(root,'office/memory/private/worker-lunch.json'),saved=JSON.parse(readFileSync(file,'utf8')),first=saved.items.find(e=>e.id==='T001')
  assert.equal(first.provider,'agy:Test Model')
  Object.assign(first,{guarded:true,asked:[]})
  writeFileSync(file,JSON.stringify(saved))
  behavior.fix=()=>({summary:'Guide',files:[{path:'docs/guide.md',content:'# Guide\n\nShorter'}]})
  await act({action:'revise',task:'T001',folder:first.folder,note:'Use shorter sentences'})
  state=await until(s=>s.mandate.asks?.some(a=>a.task==='T001'&&a.folder!==first.folder))
  const latest=state.items.find(e=>e.id==='T001')
  assert.deepEqual([latest.provider,latest.votes.map(v=>v.provider),seen],['sonnet',['sonnet'],['draft','review','fix']])
})

test('protected work never reaches Google, whether it is written, corrected or reviewed',async t=>{
  const rows=[['technical-writer',[],'Write the patient guide'],['devops-engineer',[],'Write the runbook','google'],
    ['project-manager',[],'Weekly plan'],['technical-writer',['T003'],'Short guide'],['project-manager',[],'Lunch order']]
  const {root,start,rest,calls,behavior}=await fixture(t,rows)
  const exe=join(root,process.platform==='win32'?'agy.exe':'agy'),sent=[]
  writeFileSync(exe,'mock')
  Object.assign(process.env,{AI_COMPANY_AGY_PATH:exe,AI_COMPANY_AGY_MODEL:'Test Model',AI_COMPANY_ENABLE_AGY:'1'})
  delete process.env.AI_COMPANY_AGY_HOLD
  // Counted by nobody, and it must not stop anything.
  writeFileSync(join(root,'office/memory/private/mandate-old.json'),JSON.stringify({log:[{at:Date.now(),kind:'draft',task:'T001',provider:'sonnet'},{at:Date.now(),kind:'review',task:'T001',by:5}]}))
  t.mock.method(child,'execFile',(file,args,opts,cb)=>({stdin:{on(){},end(input){
    if(args[0]==='login')return cb(null,'')
    sent.push(JSON.parse(input).message.content)
    cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'step_update',step_update:{step_type:'agent_response'}},
      {event:'result',result:{status:'SUCCESS',num_turns:1,response:'APPROVE\nFine'}}].map(r=>JSON.stringify(r)).join('\n'))
  }}}))
  syncBuiltinESMExports()
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
  // The title of this plan is ordinary, but its text is marked.
  behavior.draft=role=>role==='project-manager'&&calls.filter(c=>c.role===role&&c.kind==='draft').length===1?{summary:'Plan',files:[{path:'docs/plan.md',content:'# Plan\n\nConfidential: supplier prices'}]}:doc(role)
  await start({antigravity:true})
  const state=await rest()
  assert.deepEqual(state.items.map(e=>[e.id,e.provider]).sort(),['T001','T002','T003','T004','T005'].map(id=>[id,'sonnet']))
  assert.ok(state.items.filter(e=>e.id!=='T005').every(e=>e.votes.every(v=>v.provider==='sonnet')))
  // Only the ordinary list was read there.
  assert.deepEqual(state.items.find(e=>e.id==='T005').votes.map(v=>v.provider),['agy:Test Model'])
  assert.equal(sent.length,1)
  assert.doesNotMatch(sent[0],/patient|runbook|supplier/i)
})

test('an approval that names a real defect sends the work back, and the last one is shown to the owner',async t=>{
  const {start,rest,calls,behavior,act,until}=await fixture(t,plain.slice(0,1))
  let version=1
  behavior.draft=()=>'# SRS\n\nVersion 1'
  behavior.fix=()=>({summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]})
  behavior.review=()=>'APPROVE\nClear and complete.\nDEFECT: SRS.md section 2: the total ignores Friday, so the cook orders too little.'
  await start()
  const state=await rest()
  assert.match(calls[1].input,/starts with DEFECT:/)
  assert.deepEqual(calls.map(c=>c.kind),['draft','review','fix','review','fix','review'])
  assert.match(calls[2].input,/total ignores Friday/)
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['remarks'])
  assert.equal(state.items[0].votes[0].verdict,'approve')
  assert.equal((await act({action:'accept',task:'T001',folder:state.items[0].folder})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
})

test('a second failed correction goes to the strongest model when the owner allowed it',async t=>{
  const {start,rest,behavior}=await fixture(t,plain.slice(0,1))
  let version=1
  behavior.draft=()=>'# SRS\n\nVersion 1'
  behavior.review=()=>'CHANGES_REQUESTED\nMissing totals'
  behavior.fix=()=>({summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]})
  await start({opus:true})
  const state=await rest()
  assert.deepEqual(state.mandate.log.filter(e=>['draft','revise'].includes(e.kind)).map(e=>[e.provider,e.reason]),[['sonnet','role'],['sonnet',undefined],['opus','failed']])
  // The reviewer is never the model that made the work.
  assert.deepEqual(state.mandate.log.filter(e=>e.by).map(e=>[e.kind,e.by[0].provider]),[['review','opus'],['revise','opus'],['revise','sonnet']])
})

test('each request rechecks the approval, even inside one run',async t=>{
  let clock=Date.now(),release
  const {start,until,calls,behavior,act,flow}=await fixture(t,[['frontend-developer',[],'Lunch page']],{options:{now:()=>clock},together:1})
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page.html',content:'<p>Lunch</p>'}]})
  // Without a later test task, code needs two reviewers in the same run. This company does one thing at a time.
  behavior.review=()=>new Promise(resolve=>{release=()=>resolve('APPROVE\nFine')})
  await start()
  let state=await until(()=>release)
  assert.deepEqual(state.mandate.asks,[])
  const before=calls.length
  flow.addTask('technical-writer','Extra scope','lunch')
  release()
  state=await until(s=>s.mandate.state==='paused')
  assert.equal(state.mandate.reason,'scope')
  assert.equal(calls.length,before)
  assert.equal(state.mandate.used,before)
  release=undefined
  assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,200)
  await until(()=>release)
  clock+=8*86400000
  release()
  state=await until(s=>!s.occupied&&s.mandate.reason==='expired')
  assert.equal(calls.length,before+1)
})

test('independent tasks run together, and one that fails does not cost the other',async t=>{
  const rows=[['business-analyst',[],'Lunch rules'],['technical-writer',['T001'],'Lunch guide'],['project-manager',['T001'],'Weekly plan'],['ui-ux-designer',['T002'],'Lunch screens']]
  const {start,until,calls,behavior}=await fixture(t,rows)
  let running=0,most=0,plans=0,wrong=0
  const pairs=new Set(),open=new Set()
  const wait=async(kind,role,value)=>{
    open.add(kind+' '+role);running++;most=Math.max(most,running)
    if(open.size>1)pairs.add([...open].sort().join(' + '))
    await delay(25)
    open.delete(kind+' '+role);running--
    if(value instanceof Error)throw value
    return value
  }
  behavior.draft=role=>wait('draft',role,role==='project-manager'&&!plans++?Error('Provider down'):doc(role))
  behavior.review=(input,role)=>wait('review',role,'APPROVE\nFine')
  await start()
  // Work in progress is never offered to the owner as an unknown result.
  const state=await until(s=>{wrong+=s.mandate.asks.filter(a=>a.kind==='uncertain').length;return s.mandate.state==='finished'})
  assert.equal(wrong,0)
  // Never more than the company allows, and the screens wait for the guide that they read.
  assert.equal(most,2)
  assert.ok(pairs.has('draft project-manager + draft technical-writer'),[...pairs].join())
  assert.ok(![...pairs].some(p=>p.includes('draft business-analyst')||/ui-ux-designer.*technical-writer$/.test(p)&&p.startsWith('draft t')))
  assert.equal(state.mandate.used,calls.length)
  const log=state.mandate.log.map(e=>[e.kind,e.task].join(' '))
  assert.equal(log.filter(x=>x==='draft T002').length,1)
  assert.ok(log.includes('failed T003')&&log.includes('retry T003'))
  assert.equal(state.items.length,4)
})

test('two reviewers of one delivery answer at the same time and both votes are kept',async t=>{
  const {start,until,behavior,rest}=await fixture(t,[['frontend-developer',[],'Lunch page']])
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page.html',content:'<p>Lunch</p>'}]})
  const answers=[]
  behavior.review=(input,role)=>new Promise(resolve=>{answers.push(()=>resolve(role==='qa-engineer'?'APPROVE\nFine':'APPROVE\nClear'))})
  await start()
  const now=await until(()=>answers.length===2)
  assert.deepEqual(now.queue.map(row=>[row.owner,row.live]),[['code-reviewer',true],['qa-engineer',true]])
  // The later one answers first.
  answers[1]();await delay(30);answers[0]()
  const state=await rest()
  assert.deepEqual(state.items[0].votes.map(v=>v.role).sort(),['code-reviewer','qa-engineer'])
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['code'])
})

test('tasks are independent only when neither reads the other, even through a third one',()=>{
  const tasks=[['T001',[]],['T002',['T001']],['T003',['T002']],['T004',['T001']]].map(([id,after])=>({id,after,owner:'technical-writer'}))
  assert.deepEqual([['T002','T004'],['T001','T003'],['T003','T001'],['T003','T004'],['T002','T002']].map(([a,b])=>apart(a,b,tasks)),[true,false,false,true,false])
})

test('a failed task stops showing as work while the other one still runs',async t=>{
  const {root,start,until,behavior,rest}=await fixture(t,[['technical-writer',[],'Lunch guide'],['project-manager',[],'Weekly plan']])
  let fail,release
  behavior.draft=role=>new Promise((resolve,reject)=>{
    if(role==='technical-writer'){if(fail)resolve(doc(role));else fail=()=>reject(Error('Provider down'))}
    else release=()=>resolve(doc(role))
  })
  await start()
  await until(s=>fail&&release&&s.queue.filter(row=>row.live).length===2)
  fail()
  const now=await until(s=>s.queue.some(row=>row.over))
  assert.deepEqual(now.queue.map(row=>[row.id,!!row.live,!!row.over]),[['T001',false,true],['T002',true,false]])
  assert.equal(now.current,'T002')
  // The saved state says the same, so a restart does not bring it back as work in progress.
  const saved=JSON.parse(readFileSync(join(root,'office/memory/private/worker-lunch.json'),'utf8'))
  assert.deepEqual(saved.queue.map(row=>!!row.live),[false,true])
  release()
  assert.equal((await rest()).items.length,2)
})

test('the owner is not asked about work that runs or waits for its turn, only about failed work',()=>{
  const row=(id,extra)=>({id,...extra})
  assert.equal(underway('T001',[row('T001',{live:true})]),true)
  assert.equal(underway('T001',[row('T002',{live:true}),row('T001')]),true)
  assert.equal(underway('T001',[row('T002',{live:true}),row('T001',{over:true}),row('T001')]),false)
  // One reviewer failed and the other one still reads.
  assert.equal(underway('T001',[row('T001',{over:true}),row('T001',{live:true})]),true)
  assert.equal(underway('T001',[row('T002',{live:true})]),false)
})

test('a draft in progress is not shown as an uncertain request',async t=>{
  let release
  const {start,until,behavior}=await fixture(t,plain.slice(0,1))
  behavior.draft=()=>new Promise(resolve=>{release=()=>resolve('# SRS\n\nVersion 1')})
  await start()
  const state=await until(s=>release&&s.occupied)
  assert.equal(state.recovery[0].reason,'pending')
  assert.deepEqual(state.mandate.asks,[])
  release()
  await until(s=>s.mandate.state==='finished')
})

test('a held board lock delays an owner answer instead of dropping it',async t=>{
  let release,version=1
  const {root,start,until,behavior,act,calls}=await fixture(t,plain.slice(0,2))
  behavior.draft=role=>role==='ui-ux-designer'?new Promise(resolve=>{release=()=>resolve(doc(role))}):'# SRS\n\nVersion 1'
  behavior.fix=(input,role)=>role==='business-analyst'?{summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]}:
    {summary:'Aligned',files:[{path:'docs/ui-ux-designer.md',content:'# Flow\n\nVersion '+(++version)}]}
  await start()
  const state=await until(()=>release)
  await act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Include Fridays'})
  release()
  await until(s=>!s.occupied||s.items.length===2)
  const lock=join(root,'office/memory/private/board.json.lock')
  let held=false
  try{writeFileSync(lock,JSON.stringify({pid:process.pid,thread:99,host:hostname()}),{flag:'wx'});held=true}catch{/* The loop already holds it. */}
  await delay(80)
  if(held)rmSync(lock,{force:true})
  const end=await until(s=>s.mandate.state==='finished')
  assert.ok(!end.mandate.log.some(e=>e.kind==='dropped'))
  assert.ok(calls.some(c=>/Include Fridays/.test(c.input)))
})

test('a step that could not start can be tried again after the owner fixes it',async t=>{
  const {start,rest,until,act,behavior}=await fixture(t,plain.slice(0,1))
  behavior.review=()=>'No clear verdict'
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.kind,a.detail]),[['stuck','repeat']])
  behavior.review=()=>'APPROVE\nFine'
  assert.equal((await act({action:'retry',task:'T001'})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
})

const report=(defects,version=1)=>({summary:'Report',files:[{path:'docs/qa.md',content:'# Report\n\nVersion '+version}],...(defects?{defects}:{})})
const page=version=>({summary:'Page',files:[{path:'web/page.html',content:'<p>Lunch '+version+'</p>'}]})
const flowRows=[['frontend-developer',[],'Lunch page'],['qa-engineer',['T001'],'Test the page'],['code-reviewer',['T002'],'Check the evidence']]

test('defects from the test go back to the developer before the owner is asked',async t=>{
  const {start,rest,until,act,behavior,calls,task}=await fixture(t,flowRows)
  let version=1
  behavior.draft=role=>role==='frontend-developer'?page(1):role==='qa-engineer'?report([{task:'T001',text:'At 390px the page scrolls sideways'}]):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?page(++version):report([],++version)
  await start()
  const state=await rest()
  // One question only, after the fix was tested again and the evidence was checked.
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code']])
  assert.deepEqual(calls.map(c=>c.kind+' '+c.role),['draft frontend-developer','review code-reviewer','draft qa-engineer','review code-reviewer',
    'fix frontend-developer','review code-reviewer','fix qa-engineer','review code-reviewer','draft code-reviewer','review qa-engineer'])
  assert.match(calls.find(c=>c.kind==='fix').input,/At 390px the page scrolls sideways/)
  assert.match(calls.find(c=>c.kind==='draft'&&c.role==='qa-engineer').input,/"defects"/)
  assert.doesNotMatch(calls[0].input,/"defects"/)
  assert.match(calls[3].input,/Recorded defects: \[\{"task":"T001"/)
  // The evidence check reads the code itself, not only the test report.
  assert.match(calls.find(c=>c.kind==='draft'&&c.role==='code-reviewer').input,/Lunch 2/)
  assert.deepEqual(state.mandate.log.filter(e=>e.kind==='return').map(e=>[e.task,e.from,e.detail]),[['T001',['T002'],'1']])
  const item=state.items.find(e=>e.id==='T001')
  assert.equal(item.extraReview,undefined)
  assert.equal((await act({action:'accept',task:'T001',folder:item.folder})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.ok(['T002','T003'].every(id=>/^Orchestrator accepted /.test(task(id).result)))
})

test('a project cannot finish with an open defect unless the owner accepts it',async t=>{
  const {start,rest,until,act,behavior,task,calls}=await fixture(t,flowRows.slice(0,2))
  let version=1,broken=true
  behavior.draft=role=>role==='frontend-developer'?page(1):report(['Total is wrong'])
  behavior.fix=(_,role)=>role==='frontend-developer'?page(++version):report(broken?['Total is wrong']:[],++version)
  await start()
  let state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.defects,a.fixable]),[['T002','defects',['Total is wrong'],true]])
  assert.equal(calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').length,2)
  assert.equal(task('T001').status,'waiting')
  const folder=state.items.find(e=>e.id==='T002').folder
  assert.equal((await act({action:'fix',task:'T002',folder:'projects/other'})).statusCode,409)
  broken=false
  assert.equal((await act({action:'fix',task:'T002',folder})).statusCode,200)
  state=await until(s=>!s.occupied&&s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T002').folder!==folder)
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code']])
  await act({action:'accept',task:'T001',folder:state.items.find(e=>e.id==='T001').folder})
  await until(s=>s.mandate.state==='finished')

  const other=await fixture(t,flowRows.slice(0,2))
  let next=1
  other.behavior.draft=role=>role==='frontend-developer'?page(1):report(['Total is wrong'])
  other.behavior.fix=(_,role)=>role==='frontend-developer'?page(++next):report(['Total is wrong'],++next)
  await other.start()
  let end=await other.rest()
  await other.act({action:'known',task:'T002',folder:end.items.find(e=>e.id==='T002').folder})
  end=await other.until(s=>s.mandate.asks[0]?.kind==='code')
  await other.act({action:'accept',task:'T001',folder:end.items.find(e=>e.id==='T001').folder})
  await other.until(s=>s.mandate.state==='finished')
})

test('a test report without a defect list is retried, then brought to the owner',async t=>{
  const {start,rest,behavior,calls}=await fixture(t,flowRows.slice(0,2))
  behavior.draft=role=>role==='frontend-developer'?page(1):report()
  await start()
  const state=await rest()
  assert.ok(calls.filter(c=>c.role==='qa-engineer').length<=3)
  // The code is not held back forever by a test that cannot run.
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.detail]),[['T001','code',undefined],['T002','stuck','format']])
})

test('the owner can reopen code they accepted and it is tested again',async t=>{
  const {start,rest,until,act,behavior,calls,post,page:view}=await fixture(t,flowRows.slice(0,2))
  let version=1
  behavior.draft=role=>role==='frontend-developer'?page(1):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?page(++version):report([],++version)
  await start()
  const state=await rest()
  const {folder}=state.items.find(e=>e.id==='T001')
  // The delivered page opens for this exact delivery only. A report is not a page.
  const opened=await post('/page',{task:'T001',folder,index:0})
  assert.equal(opened.statusCode,200)
  assert.match(view(opened.json().url).body,/<p>Lunch 1<\/p>$/)
  assert.equal((await post('/page',{task:'T001',folder:'projects/other',index:0})).statusCode,404)
  assert.equal((await post('/page',{task:'T001',folder,index:1})).statusCode,404)
  assert.equal((await post('/page',{task:'T002',folder:state.items.find(e=>e.id==='T002').folder,index:0})).statusCode,400)
  await act({action:'accept',task:'T001',folder})
  await until(s=>s.mandate.state==='finished')
  assert.equal((await act({action:'revise',task:'T001',folder,note:'The page scrolls sideways on a phone'})).statusCode,200)
  const again=await until(s=>s.mandate.asks[0]?.kind==='code'&&!s.occupied)
  assert.notEqual(again.items.find(e=>e.id==='T001').folder,folder)
  assert.ok(calls.some(c=>c.kind==='fix'&&c.role==='qa-engineer'))
})

test('a tester that used its revisions still checks code that changed again',async t=>{
  const {start,rest,until,act,behavior,calls}=await fixture(t,flowRows)
  let version=1,round=0,evidence=[]
  behavior.draft=role=>role==='frontend-developer'?page(1):role==='qa-engineer'?report(['Problem 0']):report([{task:'T001',text:'Late problem'}])
  behavior.fix=(_,role)=>role==='frontend-developer'?page(++version):report(role==='qa-engineer'?(++round<2?['Problem '+round]:[]):evidence,++version)
  await start()
  let state=await rest()
  // Two developer revisions are used by the first tester, so the later defect needs the owner.
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T003','defects']])
  const before=calls.filter(c=>c.role==='qa-engineer'&&c.kind==='fix').length
  await act({action:'fix',task:'T003',folder:state.items.find(e=>e.id==='T003').folder})
  state=await until(s=>!s.occupied&&s.mandate.phase==='owner'&&s.mandate.asks[0]?.kind!=='defects')
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code']])
  assert.equal(calls.filter(c=>c.role==='qa-engineer'&&c.kind==='fix').length,before+1)
})

test('adding a missing defect to the list counts as a revision without a new report',async t=>{
  const {start,rest,behavior,calls}=await fixture(t,flowRows.slice(0,2))
  let version=1,listed=false
  behavior.draft=role=>role==='frontend-developer'?page(1):report([])
  behavior.review=input=>!listed&&/Recorded defects: \[\]/.test(input)?'CHANGES_REQUESTED\nThe report describes a wrong total that the list omits':'APPROVE\nFine'
  behavior.fix=(_,role)=>{
    if(role==='frontend-developer')return page(++version)
    if(listed)return report([],2)
    listed=true
    return report(['Total is wrong'])
  }
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code']])
  assert.match(calls.find(c=>c.kind==='fix'&&c.role==='frontend-developer').input,/Total is wrong/)
})

test('defects in two dependent developer tasks both reach their developer',async t=>{
  const {start,rest,behavior,calls}=await fixture(t,[['backend-developer',[],'Lunch totals'],['frontend-developer',['T001'],'Lunch page'],['qa-engineer',['T002'],'Test the page']])
  let version=1
  const service=n=>({summary:'Service',files:[{path:'src/totals.js',content:'export const version='+n}]})
  behavior.draft=role=>role==='backend-developer'?service(1):role==='frontend-developer'?page(1):report([{task:'T001',text:'Total is wrong'},{task:'T002',text:'Empty state is missing'}])
  behavior.fix=(_,role)=>role==='backend-developer'?service(++version):role==='frontend-developer'?page(++version):report([],++version)
  await start()
  const state=await rest()
  const sent=role=>calls.filter(c=>c.kind==='fix'&&c.role===role).map(c=>c.input)
  assert.match(sent('backend-developer')[0],/Total is wrong/)
  assert.equal(sent('frontend-developer').length,1)
  assert.match(sent('frontend-developer')[0],/Prerequisite files changed/)
  assert.match(sent('frontend-developer')[0],/Empty state is missing/)
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code'],['T002','code']])
})

// Stands in for GitHub: remembers uploads and answers each build with the given result.
function hub(result=()=>({status:'passed',failure:null})){
  const uploads=[]
  return {uploads,githubTools:{account:async()=>({status:'ready',account:'example'}),
    upload:async(input,confirm)=>{uploads.push(input);if(!confirm())return {refused:'stopped'};return {sha:String(uploads.length).repeat(40)}}},
    readBuild:async({manifest,slug})=>({repo:slug,run:uploads.length,attempt:1,sha:String(uploads.length).repeat(40),digest:manifest.digest,...result(uploads.length)})}
}

test('automatic upload builds each code revision, returns a failed build and accepts only after a pass',async t=>{
  const {uploads,...tools}=hub(n=>n===1?{status:'failed',failure:{code:'page-overflow',owner:'frontend-developer',finding:'Scrolls sideways'}}:{status:'passed',failure:null})
  const {start,until,behavior,calls,connect,task,flow,get}=await fixture(t,flowRows,tools)
  let version=1
  behavior.draft=role=>role==='frontend-developer'?page(1):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?page(++version):report([],++version)
  // Nothing may be uploaded before the owner connects the account in Settings.
  assert.equal((await start({github:'auto',repo:'lunch'})).statusCode,400)
  assert.deepEqual((await connect('auto')).json(),{mode:'auto',account:'example',status:'ready'})
  assert.deepEqual((await get()).mandate.offer.github,{mode:'auto',account:'example',repo:'',name:'lunch'})
  assert.equal((await start({github:'auto',repo:'../x'})).statusCode,400)
  assert.equal((await start({github:'auto',repo:'team-lunch'})).statusCode,200)
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'||s.mandate.state==='paused')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  assert.equal(uploads.length,2)
  assert.equal(uploads[0].slug,'example/team-lunch')
  assert.deepEqual(Object.keys(uploads[0].files).sort(),['.github/workflows/delivery-check.yml','ci/acceptance.json','ci/phone.mjs','ci/quality.mjs','ci/source.mjs','ci/steps.mjs','ci/verify.mjs','web/page.html'])
  assert.match(uploads[1].files['web/page.html'],/Lunch 2/)
  assert.match(calls.find(c=>c.kind==='fix'&&c.role==='frontend-developer').input,/Scrolls sideways/)
  assert.equal(flow.board().projects[0].repo,'https://github.com/example/team-lunch')
  assert.match(task('T001').result,/^Orchestrator accepted /)
  // The board keeps which check was sent, so a build with another one proves nothing.
  assert.deepEqual(task('T001').ci.gate.map(([name])=>name),['.github/workflows/delivery-check.yml','ci/acceptance.json','ci/phone.mjs','ci/quality.mjs','ci/source.mjs','ci/steps.mjs','ci/verify.mjs'])
  assert.deepEqual(end.mandate.log.filter(e=>['published','built'].includes(e.kind)).map(e=>e.reason??e.detail),['example/team-lunch','failed','example/team-lunch','passed'])
  // The free build runs before the paid tests, so its failure costs no test round.
  assert.equal(calls.filter(c=>c.role==='qa-engineer'&&c.kind!=='review').length,1)
})

test('without automatic upload the owner approves each revision, and may accept without a build',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect,flow}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',[],'Lunch login permissions page'],['frontend-developer',[],'Lunch notes']],tools)
  // Three independent pages, so each one has a file of its own.
  let part=0
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  await connect('ask')
  await start({github:'ask',repo:'lunch'})
  let state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.publish]),[['T001','code',true],['T002','sensitive',true],['T003','code',true]])
  assert.equal(uploads.length,0)
  const folder=id=>state.items.find(e=>e.id===id).folder
  assert.equal((await act({action:'publish',task:'T001',folder:'projects/other',checks:''})).statusCode,409)
  await act({action:'publish',task:'T001',folder:folder('T001'),checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks.length===2)
  assert.equal(uploads.length,1)
  // A passed build does not decide sensitive work.
  await act({action:'publish',task:'T002',folder:folder('T002'),checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T002').ci==='passed')
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T002','sensitive'],['T003','code']])
  await act({action:'accept',task:'T002',folder:folder('T002')})
  await act({action:'accept',task:'T003',folder:folder('T003')})
  await until(s=>s.mandate.state==='finished')
  assert.equal(uploads.length,2)
  assert.equal(flow.board().tasks.filter(t=>t.result.startsWith('Owner accepted ')).length,2)
})

test('work that a later request of the owner makes sensitive is not uploaded or accepted without them',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect,task,root}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',[],'Lunch notes']],tools)
  let part=0,version=1
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  behavior.fix=()=>({summary:'Page',files:[{path:'web/page-1.html',content:'<p>Lunch '+(++version)+'</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.state==='finished')
  const item=()=>state.items.find(e=>e.id==='T001'),sent=uploads.length
  // An ordinary change still goes the whole way by itself.
  await act({action:'revise',task:'T001',folder:item().folder,note:'Show the newest dish first'})
  state=await until(s=>s.mandate.state==='finished'&&uploads.length===sent+1)
  await act({action:'revise',task:'T001',folder:item().folder,note:'ضيف صفحة دخول للمطبخ'})
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length,task('T001').status],[[['T001','publish']],sent+1,'waiting'])
  // The mark is saved with the work, so it does not depend on this process or on the log.
  const saved=JSON.parse(readFileSync(join(root,'office/memory/private/worker-lunch.json'),'utf8')).items.find(e=>e.id==='T001')
  assert.equal(saved.guarded,true)
  await act({action:'publish',task:'T001',folder:item().folder,checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T001').ci==='passed')
  // The build passed, and the decision is still theirs.
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T001','sensitive']],sent+2])
  // The next version is another version, so the earlier approval does not cover it.
  await act({action:'revise',task:'T001',folder:item().folder,note:'Use a larger heading'})
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T001','publish']],sent+2])
  await act({action:'publish',task:'T001',folder:item().folder,checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T001').ci==='passed')
  assert.equal((await act({action:'accept',task:'T001',folder:item().folder})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
})

test('Arabic marks do not hide a login from the upload rule, also after a restart',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect,task,root,reopen}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',[],'Lunch notes']],tools)
  let part=0,version=1
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  behavior.fix=()=>({summary:'Page',files:[{path:'web/page-1.html',content:'<p>Lunch '+(++version)+'</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.state==='finished')
  const item=()=>state.items.find(e=>e.id==='T001'),sent=uploads.length
  const saved=()=>JSON.parse(readFileSync(join(root,'office/memory/private/worker-lunch.json'),'utf8')).items.find(e=>e.id==='T001')
  // The terms are exact: only a change can be held, and only by yes or no.
  assert.equal((await act({action:'revise',task:'T001',folder:item().folder,note:'Larger',hold:'yes'})).statusCode,400)
  assert.equal((await act({action:'accept',task:'T001',folder:item().folder,hold:true})).statusCode,400)
  const note='ضيف صفحة دُخول للمطبخ'
  await act({action:'revise',task:'T001',folder:item().folder,note})
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length,task('T001').status,saved().guarded],[[['T001','publish']],sent,'waiting',true])
  // The owner reads their own words, with the marks.
  assert.equal(saved().asked.at(-1).text,note)
  await reopen()
  await act({action:'resume',scope:(await rest()).mandate.offer.scope})
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T001','publish']],sent])
})

test('a change that the owner holds is not uploaded or accepted without them, whatever its words are',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect,task}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  let version=1
  behavior.draft=()=>page(1)
  behavior.fix=()=>page(++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.state==='finished')
  const r=await act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Show the newest dish first',hold:true})
  assert.equal(r.statusCode,200)
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length,task('T001').status],[[['T001','publish']],1,'waiting'])
  await act({action:'publish',task:'T001',folder:state.items[0].folder,checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.items[0].ci==='passed')
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T001','sensitive']],2])
})

test('a hold is kept when its change waits, is replaced or cannot be made',async t=>{
  const {start,until,act,behavior,root,task}=await fixture(t,[['frontend-developer',[],'Lunch page'],['business-analyst',[]]])
  let release
  behavior.draft=role=>role==='business-analyst'?new Promise(resolve=>{release=()=>resolve('# SRS')}):page(1)
  await start()
  await until(()=>release)
  let state=await until(s=>s.items.some(e=>e.id==='T001')&&task('T001').status!=='doing')
  const folder=state.items.find(e=>e.id==='T001').folder
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Show the newest dish first',hold:true})).statusCode,200)
  // A later answer takes the place of the change, and it cannot be carried out.
  assert.equal((await act({action:'restore',task:'T001',folder,version:'none'})).statusCode,200)
  release()
  state=await until(s=>s.mandate.log.some(e=>e.kind==='dropped'))
  assert.equal(JSON.parse(readFileSync(join(root,'office/memory/private/worker-lunch.json'),'utf8')).items.find(e=>e.id==='T001').guarded,true)
})

test('code that follows a document which became sensitive waits for the owner too',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect}=await fixture(t,[['business-analyst',[]],['frontend-developer',['T001'],'Lunch page']],tools)
  let version=1
  behavior.draft=role=>role==='business-analyst'?'# SRS\n\nVersion 1':page(1)
  behavior.fix=(input,role)=>role==='business-analyst'?{summary:'Revised',files:[{path:'SRS.md',content:'# SRS\n\nVersion '+(++version)}]}:page(++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>['finished','paused'].includes(s.mandate.state)||s.mandate.phase==='owner')
  assert.equal(state.mandate.state,'finished',JSON.stringify(state.mandate.asks))
  const sent=uploads.length,old=state.items.find(e=>e.id==='T002').folder
  await act({action:'revise',task:'T001',folder:state.items.find(e=>e.id==='T001').folder,note:'Each worker sees their own list',hold:true})
  state=await rest()
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T001','sensitive']],sent])
  await act({action:'accept',task:'T001',folder:state.items.find(e=>e.id==='T001').folder})
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T002').folder!==old)
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length],[[['T002','publish']],sent])
})

// Accepted code goes back when the owner agrees to it. Code that still waits goes back by itself.
for(const github of ['auto','off'])test('code that a held test report sends back waits for the owner too, uploads '+github,async t=>{
  const {uploads,...tools}=hub()
  const {start,until,act,behavior,connect,task}=await fixture(t,[['frontend-developer',[],'Lunch page'],['qa-engineer',['T001'],'Test the lunch page']],tools)
  let tests=1
  behavior.draft=role=>role==='qa-engineer'?report([]):page(1)
  behavior.fix=(input,role)=>role==='qa-engineer'?report(tests++===1?[{task:'T001',text:'Total is wrong'}]:[],tests):page(2)
  await connect('auto')
  await start(github==='auto'?{github,repo:'lunch'}:{})
  let state=await until(s=>github==='auto'?s.mandate.state==='finished':!s.occupied&&s.mandate.phase==='owner')
  const item=id=>state.items.find(e=>e.id===id),sent=uploads.length,old=item('T001').folder
  assert.equal(task('T001').status,github==='auto'?'done':'waiting')
  assert.equal((await act({action:'revise',task:'T002',folder:item('T002').folder,note:'Try the total of a full week',hold:true})).statusCode,200)
  if(github==='auto'){
    state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks[0]?.kind==='defects')
    await act({action:'fix',task:'T002',folder:item('T002').folder})
  }
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T001').folder!==old)
  assert.ok(state.mandate.asks.some(a=>a.task==='T001'&&a.kind===(github==='auto'?'publish':'sensitive')),JSON.stringify(state.mandate.asks))
  assert.deepEqual([uploads.length,task('T001').status],[sent,'waiting'])
})

test('a green build of a repository that somebody else changed is shown to the owner and never sent again to become proof',async t=>{
  const {uploads,...tools}=hub(n=>n===1?{status:'passed',failure:null,sha:'d'.repeat(40)}:{status:'passed',failure:null})
  const {start,until,act,behavior,connect,task}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',['T001'],'Menu page']],tools)
  let part=0
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner')
  const [ask]=state.mandate.asks,item=state.items.find(e=>e.id==='T001')
  assert.deepEqual([ask.task,ask.kind,item.ci,item.ciLoose,uploads.length,task('T001').status],['T001','code','passed','commit',1,'waiting'])
  assert.equal((await act({action:'accept',task:'T001',folder:ask.folder})).statusCode,200)
  // Their acceptance covers the repository as it is, so the next part continues from that commit by itself.
  state=await until(s=>s.mandate.state==='finished')
  assert.deepEqual([uploads.length,uploads[1].trusted.includes('d'.repeat(40))],[2,true])
  assert.match(task('T002').result,/^Orchestrator accepted /)
})

test('an upload over the changes of somebody else ends with the owner, although its own build passes',async t=>{
  const {uploads,...tools}=hub(),send=tools.githubTools.upload
  tools.githubTools.upload=async(...args)=>({...await send(...args),mixed:true})
  const {start,until,behavior,connect,task}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const state=await until(s=>s.mandate.phase==='owner')
  assert.deepEqual([state.mandate.asks.map(a=>a.kind),state.items[0].ciLoose,uploads.length,task('T001').ci.mixed],[['code'],'commit',1,true])
})

test('later uploads over a change that the owner has not accepted stay with the owner',async t=>{
  // The first upload lands on a changed repository. The second one starts from that very commit.
  const {uploads,...tools}=hub(),send=tools.githubTools.upload
  tools.githubTools.upload=async(input,confirm)=>({...await send(input,confirm),...(input.trusted.length?{}:{mixed:true})})
  const {start,until,act,behavior,connect,task}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',[],'Menu page']],tools)
  let part=0
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks.length===2)
  assert.deepEqual([uploads.map(u=>u.trusted),state.items.map(e=>e.ciLoose)],[[[],[]],['commit','commit']])
  for(const ask of state.mandate.asks)assert.equal((await act({action:'accept',task:ask.task,folder:ask.folder})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.ok(['T001','T002'].every(id=>task(id).result.startsWith('Owner accepted ')))
})

test('a failed build of a changed repository costs no correction before the owner has seen it',async t=>{
  const {uploads,...tools}=hub(()=>({status:'failed',failure:{code:'page-overflow',owner:'frontend-developer',finding:'Scrolls sideways'},sha:'d'.repeat(40)}))
  const {start,until,behavior,connect,calls}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const state=await until(s=>s.mandate.phase==='owner')
  assert.deepEqual([state.mandate.asks.map(a=>[a.kind,a.detail]),state.items[0].ciLoose,calls.filter(c=>c.kind==='fix').length,uploads.length],[[['build','page-overflow']],'commit',0,1])
})

// Every route on which a failed build could start work: the two diagnoses against each kind of evidence.
const failing=(code,more={})=>({status:'failed',failure:{code,owner:code==='ci-unknown'?'devops-engineer':'frontend-developer',finding:'Broken'},...more})
const lunchBoard=(root,change)=>{
  const file=join(root,'office/memory/private/board.json'),data=JSON.parse(readFileSync(file,'utf8'))
  change(data)
  writeFileSync(file,JSON.stringify(data))
}

test('a failed build that proves nothing starts no work of any kind, also after a restart',async t=>{
  for(const code of ['page-overflow','ci-unknown'])for(const kind of ['other commit','mixed upload','no record']){
    // An unknown fault has no lesson to show.
    const label=code+', '+kind,shown=code==='ci-unknown'?undefined:code
    const {uploads,...tools}=hub(()=>failing(code,kind==='other commit'?{sha:'d'.repeat(40)}:{})),send=tools.githubTools.upload
    if(kind==='mixed upload')tools.githubTools.upload=async(...args)=>({...await send(...args),mixed:true})
    // The run ends only after the record was taken away, as with an upload from before the Office kept its commit and check.
    let ended=kind!=='no record'
    const read=tools.readBuild
    tools.readBuild=async input=>{if(!ended)throw Error('Still running');return read(input)}
    const f=await fixture(t,[['frontend-developer',[],'Lunch page'],['technical-writer',[],'Lunch guide']],{...tools,options:{interval:20}}),{start,until,act,get,behavior,connect,calls,root,flow}=f
    behavior.draft=role=>role==='technical-writer'?doc(role):page(1)
    await connect('auto')
    await start({github:'auto',repo:'lunch'})
    if(!ended){
      await until(s=>f.task('T001').ci?.commit,label)
      await f.reopen(()=>lunchBoard(root,data=>{const {ci}=data.tasks[0];delete ci.gate;delete ci.commit}))
      ended=true
      await act({action:'resume',scope:(await get()).mandate.offer.scope})
    }
    let state=await until(s=>s.mandate.phase==='owner',label)
    const seen=()=>[state.mandate.asks.map(a=>[a.task,a.kind,a.detail]),flow.board().tasks.filter(x=>x.project==='lunch').length,calls.filter(c=>c.role==='devops-engineer'||c.kind==='fix').length,uploads.length]
    assert.deepEqual(seen(),[[['T001','build',shown]],2,0,1],label)
    // The rest of the project went on. Nothing is reserved for the held result.
    assert.equal(f.task('T002').status,'done',label)
    const spent=[calls.length,state.mandate.used]
    await f.reopen()
    state=await get()
    assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,200)
    state=await f.rest()
    assert.deepEqual([seen(),calls.length,state.mandate.used],[[[['T001','build',shown]],2,0,1],...spent],label)
    assert.equal(!!state.mandate.asks[0].investigate,code==='ci-unknown',label)
  }
})

test('the owner can have the same files built once more, and the answer comes back to them',async t=>{
  const {uploads,...tools}=hub(()=>failing('page-overflow',{sha:'d'.repeat(40)}))
  const {start,until,act,behavior,connect,calls}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner')
  const spent=calls.length
  for(const count of [2,3]){
    const [ask]=state.mandate.asks
    assert.deepEqual([ask.kind,ask.rebuild],['build',true])
    assert.equal((await act({action:'publish',task:'T001',folder:ask.folder,checks:ask.checks??''})).statusCode,200)
    state=await until(s=>uploads.length===count&&s.mandate.phase==='owner')
  }
  assert.deepEqual([state.mandate.asks.map(a=>a.kind),uploads.length,calls.length],[['build'],3,spent])
})

test('another look at a build reads the latest run, also when there was nothing new to upload',async t=>{
  let repeated=false
  const {uploads,...tools}=hub(()=>({...(repeated?{status:'passed',failure:null,attempt:2}:failing('page-overflow')),sha:'1'.repeat(40)}))
  tools.githubTools.upload=async(input,confirm)=>{uploads.push(input);confirm();return {sha:'1'.repeat(40),mixed:true}}
  const {start,until,act,behavior,connect,calls}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner')
  const spent=calls.length,[ask]=state.mandate.asks
  repeated=true
  await act({action:'publish',task:'T001',folder:ask.folder,checks:ask.checks??''})
  state=await until(s=>s.mandate.asks?.[0]?.kind==='code')
  assert.deepEqual([state.items[0].ci,state.items[0].ciLoose,calls.length],['passed','commit',spent])
})

test('a failed build that counts still starts its correction or its investigation',async t=>{
  for(const code of ['page-overflow','ci-unknown']){
    const {uploads,...tools}=hub(()=>failing(code))
    const {start,until,behavior,connect,calls,flow}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
    behavior.draft=role=>role==='devops-engineer'?doc(role):page(1)
    await connect('auto')
    await start({github:'auto',repo:'lunch'})
    await until(s=>s.mandate.phase==='owner',code)
    assert.deepEqual([calls.some(c=>c.kind==='fix'),calls.some(c=>c.kind==='draft'&&c.role==='devops-engineer'),flow.board().tasks.length],code==='ci-unknown'?[false,true,2]:[true,false,1],code)
  }
})

test('the owner can open the investigation of a build that proves little, and it covers that one task',async t=>{
  const {uploads,...tools}=hub(()=>failing('ci-unknown',{sha:'d'.repeat(40)}))
  const {start,rest,until,act,behavior,connect,calls,task}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=role=>role==='devops-engineer'?doc(role):page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner')
  const {folder}=state.mandate.asks[0]
  assert.equal((await act({action:'investigate',task:'T001',folder:'projects/lunch/other'})).statusCode,409)
  assert.equal((await act({action:'investigate',task:'T001',folder})).statusCode,200)
  state=await until(s=>s.mandate.asks?.length===2)
  assert.deepEqual([task('T002').owner,calls.filter(c=>c.role==='devops-engineer'&&c.kind==='draft').length,state.mandate.asks.map(a=>[a.task,a.kind,!!a.investigate])],
    ['devops-engineer',1,[['T001','build',false],['T002','operations',false]]])
  // One answer opens one task.
  assert.equal((await act({action:'investigate',task:'T001',folder})).statusCode,409)
  state=await rest()
  assert.equal(state.mandate.state,'active')
})

for(const answer of ['investigate','drop'])test('an investigation that an untrusted build opened earlier waits for the owner, whatever is uploaded next: '+answer,async t=>{
  const {uploads,...tools}=hub(n=>n===1?failing('ci-unknown',{sha:'d'.repeat(40)}):{status:'passed',failure:null})
  const {start,rest,until,act,get,behavior,connect,calls,task,root,reopen}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=role=>role==='devops-engineer'?doc(role):page(1)
  behavior.fix=()=>page(2)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner')
  // What the earlier version of the Office left behind: an open task, and nothing that says it is on hold.
  await reopen(()=>lunchBoard(root,data=>{
    const [own]=data.tasks
    data.tasks.push({id:'T002',project:'lunch',owner:'devops-engineer',title:'Investigate T001 CI 1 (ci-unknown). Broken',status:'todo',after:[]})
    own.ci.followup='T002'
  }))
  state=await get()
  assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,200)
  state=await rest()
  const made=()=>calls.filter(c=>c.role==='devops-engineer').length
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind,!!a.investigate]),made()],[[['T001','build',false],['T002','doubt',false]],0])
  // A new version of the page builds well, and the old investigation still waits.
  await act({action:'revise',task:'T001',folder:state.mandate.asks[0].folder,note:'Shorten the list'})
  state=await until(s=>s.mandate.asks?.length===1&&task('T001').status==='done')
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),made(),uploads.length],[[['T002','doubt']],0,2])
  if(answer==='drop'){
    assert.equal((await act({action:'drop',task:'T001',folder:''})).statusCode,409)
    // It costs nothing, so it also works for a team that has used all of its requests.
    const file=join(root,'office/memory/private/mandate-lunch.json'),saved=JSON.parse(readFileSync(file,'utf8'))
    await reopen(()=>writeFileSync(file,JSON.stringify({...saved,state:'paused',reason:'requests',used:saved.limit})))
    assert.equal((await act({action:'drop',task:'T002',folder:''})).statusCode,200)
    await until(s=>s.mandate.state==='finished')
    assert.deepEqual([made(),task('T002').status],[0,'done'])
    return
  }
  assert.equal((await act({action:'investigate',task:'T002',folder:''})).statusCode,200)
  state=await until(s=>s.mandate.asks?.[0]?.kind==='operations')
  assert.ok(made()>0)
})

test('findings of reviewers are still corrected when the build of the same version proves nothing',()=>{
  const item={id:'T001',folder:'p',files:['web/a.js'],required:['code-reviewer'],votes:[{role:'code-reviewer',verdict:'changes'}],ci:'failed',ciCode:'ci-unknown',ciLoose:'commit'}
  const task={id:'T001',owner:'frontend-developer',title:'Page',acceptance:'Works',after:[],status:'waiting',reason:'Review p',ci:{status:'failed',action:'investigate'}}
  const {moves,asks}=assess({tasks:[task],brief:'Lunch',items:[item],retries:2,hub:{mode:'auto'}})
  assert.deepEqual([moves.map(m=>[m.action,m.from,m.disputed]),asks],[[['revise',['code-reviewer'],true]],[]])
})

test('a commit whose answer was lost is recognised as the work of the Office',async t=>{
  const {uploads,...tools}=hub(),sha='e'.repeat(40)
  tools.githubTools.upload=async(input,confirm)=>{
    uploads.push({trusted:[...input.trusted]})
    confirm()
    return uploads.length<3?{refused:'github',made:sha}:{sha:String(uploads.length).repeat(40)}
  }
  const {start,until,act,behavior,connect,root}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',['T001'],'Menu page']],tools)
  let part=0
  behavior.draft=()=>({summary:'Page',files:[{path:'web/page-'+(++part)+'.html',content:'<p>Lunch</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const state=await until(s=>s.mandate.asks?.[0]?.kind==='publish')
  assert.equal(JSON.parse(readFileSync(join(root,'office/memory/private/worker-lunch.json'),'utf8')).items[0].sent,sha)
  await act({action:'publish',task:'T001',folder:state.mandate.asks[0].folder,checks:''})
  await until(s=>s.mandate.state==='finished')
  // The other parts of the project know it too.
  assert.deepEqual(uploads.map(u=>u.trusted.includes(sha)),[false,true,true,true])
})

test('a restart during a sensitive change keeps the work with the owner, also when the request left the list',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,get,behavior,connect,task,root,reopen,calls}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.state==='finished')
  const first=state.items[0].folder,file=join(root,'office/memory/private/worker-lunch.json')
  // The Office closes while the change is being made: the mark is saved, and nothing was decided with it yet.
  let reached
  const working=new Promise(done=>{reached=done})
  behavior.fix=()=>{reached();return new Promise(()=>{})}
  await act({action:'revise',task:'T001',folder:first,note:'Add a login page for the kitchen'})
  await working
  await reopen(()=>{
    const saved=JSON.parse(readFileSync(file,'utf8')),item=saved.items[0]
    assert.deepEqual([item.folder,item.guarded],[first,true])
    delete item.asked
    item.votes=item.votes.map(v=>v.role==='owner'?{...v,finding:'Improve the page'}:v)
    writeFileSync(file,JSON.stringify(saved))
  })
  behavior.fix=()=>page(2)
  state=await get()
  assert.deepEqual([state.mandate.state,state.mandate.reason],['paused','restart'])
  assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,200)
  state=await rest()
  assert.notEqual(state.items[0].folder,first)
  assert.deepEqual([state.mandate.asks.map(a=>[a.task,a.kind]),uploads.length,task('T001').status],[[['T001','publish']],1,'waiting'],JSON.stringify(state.mandate))
  assert.ok(calls.length>3)
})

test('a refused upload stops for the owner, who can change the repository',async t=>{
  const {uploads,...tools}=hub()
  let refuse='repo-used'
  tools.githubTools.upload=async input=>{uploads.push(input);return refuse?{refused:refuse}:{sha:String(uploads.length).repeat(40)}}
  const {start,rest,until,act,behavior,connect,flow}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'taken'})
  const state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.kind,a.detail]),[['publish','repo-used']])
  assert.equal(uploads.length,1)
  assert.equal(flow.board().projects[0].repo,undefined)
  assert.equal(flow.board().tasks[0].ci,undefined)
  refuse=''
  assert.equal((await act({action:'github',github:'auto',repo:'lunch-new'})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.equal(uploads.at(-1).slug,'example/lunch-new')
})

test('one missed answer from GitHub repeats the upload, and a second one stops for the owner',async t=>{
  const {uploads,...tools}=hub(),answers=['missed','sent','missed','missed','sent','stopped'],busy=[]
  tools.githubTools.upload=async(input,confirm)=>{
    const answer=answers[uploads.push(input)-1]
    const turn=uploads.length
    // Only the first failure of a step is followed by a pause. A slow computer cannot change the answer.
    if([1,3].includes(turn))setTimeout(async()=>{const {occupied}=await get();if(uploads.length===turn)busy.push(occupied)},4)
    if(answer==='stopped')await act({action:'stop'})
    if(answer!=='sent')return {refused:'github'}
    return confirm()?{sha:String(uploads.length).repeat(40)}:{refused:'stopped'}
  }
  const {start,rest,until,act,behavior,connect,task,get}=await fixture(t,[['frontend-developer',[],'Lunch page'],['frontend-developer',['T001'],'Menu page'],['frontend-developer',['T002'],'Order page']],{...tools,options:{interval:150}})
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.asks?.[0]?.kind==='publish')
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.detail]),[['T002','github']])
  assert.equal(task('T001').status,'done')
  assert.equal(uploads.length,4)
  await act({action:'publish',task:'T002',folder:state.mandate.asks[0].folder,checks:''})
  // A stop between the two tries wins, and the step stays open for a later continue.
  await until(s=>s.mandate.log.some(e=>e.kind==='refused'&&e.reason==='lost'))
  state=await rest()
  // Nothing is sent after the stop, and nothing else could run during the pauses.
  assert.equal(uploads.length,6)
  assert.ok(busy.length>=1&&busy.every(Boolean),String(busy))
  assert.notEqual(state.mandate.state,'active')
  assert.equal(task('T002').status,'done')
  assert.notEqual(task('T003').status,'done')
})

test('a file that belongs to another developer is never replaced on GitHub',async t=>{
  // The rule itself: the first one keeps the path, whatever its letter case, and a taken path never becomes a right.
  const {owners,ownRule,clashText}=await import('../apps/api/src/reviews.mjs')
  const tasks=[{id:'T001',owner:'frontend-developer',title:'Page',after:[]},{id:'T002',owner:'backend-developer',title:'Service',after:[]},{id:'T003',owner:'technical-writer',title:'Guide',after:[]}]
  const file=(id,...names)=>({id,files:names.map(path=>({path}))})
  const first=file('T001','index.html','README.md','fonts/cairo.css'),guide=file('T003','GUIDE.md')
  assert.deepEqual([...owners(tasks[1],[first,guide],tasks)],[['index.html','T001'],['readme.md','T001']])
  const service={...file('T002','readme.MD','api/server.mjs'),clash:['readme.md']}
  assert.deepEqual([...owners(tasks[0],[first,service],tasks)],[['api/server.mjs','T002']])
  assert.deepEqual([...owners(tasks[1],[first,service],tasks)],[['index.html','T001'],['readme.md','T001']])
  // Two old deliveries that already share a path keep it. The Office does not know who was first.
  assert.equal(owners(tasks[1],[first,file('T002','README.md')],tasks).has('readme.md'),false)
  assert.equal(owners(tasks[2],[first,guide],tasks).size,0)
  // A task that follows another one has read its files and may change them, but not those of the task before that one.
  const app={id:'T004',owner:'mobile-developer',title:'App',after:['T002']},chain=[...tasks,app]
  assert.deepEqual([...owners(app,[first,file('T002','api/server.mjs')],chain)],[['index.html','T001'],['readme.md','T001']])
  // Two tasks that both follow the page have not read each other. The second newer page goes back.
  const [b,c]=['T005','T006'].map(id=>({id,owner:'frontend-developer',title:id,after:['T001']})),both=[...tasks,b,c]
  assert.equal(owners(b,[first],both).size,0)
  assert.equal(owners(c,[first,file('T005','index.html')],both).get('index.html'),'T005')
  // In a line of three, the last one replaces both earlier versions on purpose.
  assert.equal(owners({...c,after:['T005']},[first,file('T005','index.html')],both).has('index.html'),false)
  // Another company hears the rule, never the titles or paths of its colleagues.
  assert.match(ownRule(tasks[1],[first],tasks,false),/One file has one owner/)
  assert.doesNotMatch(ownRule(tasks[1],[first],tasks,false),/Page|readme/)
  assert.match(ownRule(tasks[1],[first],tasks),/One file has one owner[^]*readme\.md \(T001\)/)
  assert.equal(ownRule(tasks[1],[first],tasks.slice(1)),'')
  assert.equal(ownRule(tasks[2],[first],tasks),'')
  assert.match(clashText(['readme.md'],new Map([['readme.md','T001']])),/would replace them: readme\.md \(T001\)\./)

  // An employee who never listens: two returns, then the owner. No version of it reaches GitHub.
  const {uploads,...tools}=hub(),{start,rest,until,act,behavior,connect,calls}=await fixture(t,[['frontend-developer',[],'Lunch page'],['backend-developer',[],'Lunch service']],tools)
  behavior.draft=role=>role==='backend-developer'?{summary:'Service',files:[{path:'web/page.html',content:'<p>service</p>'}]}:page(1)
  let place='web/page.html'
  behavior.fix=()=>({summary:'Service again',files:[{path:place,content:'<p>service '+calls.length+'</p>'}]})
  await connect('auto')
  await start({github:'auto',repo:'lunch-app'})
  let state=await rest()
  const ask=state.mandate.asks.find(a=>a.task==='T002'),item=state.items.find(e=>e.id==='T002')
  assert.deepEqual([ask.kind,ask.detail,item.revisions,item.votes.map(v=>v.role)],['stuck','revisions',2,['coordinator']])
  assert.ok(!calls.some(c=>c.kind==='review'&&c.input.includes('Lunch service')&&c.input.includes('<p>service')))
  // Even the owner cannot let it through by accident. A change is the way out, and it works.
  assert.equal((await act({action:'accept',task:'T002',folder:ask.folder})).statusCode,409)
  assert.equal(uploads.length,1)
  place='api/page.html'
  assert.equal((await act({action:'revise',task:'T002',folder:ask.folder,note:'Use the folder api'})).statusCode,200)
  state=await until(s=>s.mandate.state==='finished')
  assert.deepEqual(state.items.map(e=>e.files),[['web/page.html'],['api/page.html']])
  assert.equal(uploads.length,2)
})

test('a new revision of sensitive code needs a new upload approval',async t=>{
  const {uploads,...tools}=hub(n=>n===1?{status:'failed',failure:{code:'page-error',owner:'frontend-developer',finding:'Throws'}}:{status:'passed',failure:null})
  const {start,rest,until,act,behavior,connect}=await fixture(t,[['frontend-developer',[],'Lunch login permissions page']],tools)
  let version=1
  behavior.draft=()=>page(1)
  behavior.fix=()=>page(++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await rest()
  assert.deepEqual(state.mandate.asks.map(a=>[a.kind,a.publish]),[['sensitive',true]])
  await act({action:'publish',task:'T001',folder:state.items[0].folder,checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks[0]?.kind==='publish')
  assert.equal(uploads.length,1)
  await act({action:'publish',task:'T001',folder:state.items[0].folder,checks:''})
  state=await until(s=>s.mandate.phase==='owner'&&s.items[0].ci==='passed')
  assert.equal(uploads.length,2)
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['sensitive'])
})

test('going back to a version that was uploaded before asks for the upload again',async t=>{
  const {uploads,...tools}=hub()
  const {start,rest,until,act,behavior,connect}=await fixture(t,[['frontend-developer',[],'Lunch login permissions page']],tools)
  let version=1
  behavior.draft=()=>page(1)
  behavior.fix=()=>page(++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await rest()
  const publish=async n=>{
    await act({action:'publish',task:'T001',folder:state.items[0].folder,checks:''})
    state=await until(s=>uploads.length===n&&s.mandate.phase==='owner'&&s.items[0].ci==='passed')
  }
  const first=state.items[0].folder
  await publish(1)
  await act({action:'revise',task:'T001',folder:first,note:'Make the title larger'})
  state=await until(s=>s.mandate.phase==='owner'&&s.items[0].folder!==first&&s.mandate.asks[0]?.kind==='publish')
  await publish(2)
  const {used}=state.mandate
  assert.equal((await act({action:'restore',task:'T001',folder:state.items[0].folder,version:first})).statusCode,200)
  state=await rest()
  // The build of the replaced version does not count, and neither does the old upload approval.
  assert.deepEqual([state.items[0].folder,state.items[0].ci,uploads.length,state.mandate.used],[first,'pending',2,used])
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['publish'])
  assert.equal((await act({action:'accept',task:'T001',folder:first})).statusCode,409)
  await publish(3)
  assert.match(uploads[2].files['web/page.html'],/Lunch 1/)
  assert.deepEqual(state.mandate.asks.map(a=>a.kind),['sensitive'])
})

test('going back to an earlier version is done completely or not at all',async t=>{
  const {uploads,...tools}=hub()
  const {start,until,act,behavior,connect,get,root,task,reopen,calls}=await fixture(t,[['frontend-developer',[],'Lunch login permissions page']],tools)
  let version=1
  behavior.draft=()=>page(1)
  behavior.fix=()=>page(++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  // Both versions were uploaded and built, each with its own approval.
  const built=async n=>{
    const {folder}=(await until(s=>s.mandate.phase==='owner'&&s.items[0].ci!=='passed')).items[0]
    await act({action:'publish',task:'T001',folder,checks:''})
    await until(s=>uploads.length===n&&s.mandate.phase==='owner'&&s.items[0].ci==='passed')
    return folder
  }
  const first=await built(1)
  await act({action:'revise',task:'T001',folder:first,note:'Make the title larger'})
  const second=await built(2),sent=calls.length
  await act({action:'stop'})
  const journal=join(root,'office/memory/private/worker-lunch.json'),places=['office/board','office/memory/private']
  const files=()=>places.flatMap(dir=>readdirSync(join(root,dir),{withFileTypes:true}).filter(e=>e.isFile()).map(e=>[dir+'/'+e.name,readFileSync(join(root,dir,e.name),'utf8')]))
  const back=()=>act({action:'restore',task:'T001',folder:second,version:first})
  const watch=use=>{
    const replace=fs.renameSync
    t.mock.method(fs,'renameSync',(from,to)=>{use(String(to));replace(from,to)})
    syncBuiltinESMExports()
  }
  const calm=()=>{t.mock.restoreAll();syncBuiltinESMExports()}
  t.after(calm)
  // The board cannot be written. The owner reads a refusal, so a later look does not go back after all.
  watch(to=>{if(/[\\/]board\.json$/.test(to))throw Error('disk')})
  assert.equal((await back()).statusCode,500)
  calm()
  assert.deepEqual([(await get()).items[0].folder,task('T001').reason,'saving' in JSON.parse(readFileSync(journal,'utf8'))],[second,'Review '+second,false])
  // A stop between two saves: afterwards the board and the record name the same version, whichever one it is.
  const moments=[]
  watch(to=>{if(to.startsWith(root))moments.push(files())})
  assert.equal((await back()).statusCode,200)
  calm()
  const found=new Set()
  for(const moment of moments){
    await reopen(()=>{for(const [name,content] of moment)writeFileSync(join(root,name),content)})
    const {items:[{folder}],mandate}=await get()
    found.add(folder)
    assert.equal(task('T001').reason,'Review '+folder)
    await act({action:'resume',scope:mandate.offer.scope})
    const {asks}=(await until(s=>s.mandate.phase==='owner')).mandate
    // The old approval and the old build never count for the version that came back.
    assert.deepEqual([asks.map(a=>a.kind),uploads.length,calls.length],[[folder===first?'publish':'sensitive'],2,sent])
    await act({action:'stop'})
  }
  assert.deepEqual([moments.length>=4,[...found].sort()],[true,[first,second].sort()])
})

test('work that was saved before a stop never replaces a version that came after it',async t=>{
  const {start,until,behavior,get,root,task,reopen,act}=await fixture(t,[['technical-writer',[],'Lunch guide']])
  behavior.draft=()=>doc('writer')
  await start({requests:1})
  await until(s=>s.mandate.state==='paused'&&!s.occupied)
  const journal=join(root,'office/memory/private/worker-lunch.json'),record=JSON.parse(readFileSync(journal,'utf8')),[entry]=record.items
  // The leftover names a version that the board no longer knows.
  await reopen(()=>writeFileSync(journal,JSON.stringify({...record,saving:{from:'projects/lunch/generated/T001-older',entry:{...entry,folder:'projects/lunch/generated/T001-old'}}})))
  assert.deepEqual([(await get()).items[0].folder,task('T001').reason,'saving' in JSON.parse(readFileSync(journal,'utf8'))],[entry.folder,'Review '+entry.folder,false])
  await act({action:'extend',requests:1})
  assert.equal((await until(s=>s.mandate.state==='finished')).items[0].folder,entry.folder)
})

test('the owner change stays above the older criteria in every later review and correction',async t=>{
  const {start,rest,act,calls,behavior,get}=await fixture(t,[['security-engineer',[],'Publishing guide']])
  await start()
  let state=await rest()
  const first=state.items[0].folder
  assert.ok(!calls.some(c=>c.input.includes('Changes that the owner asked for')))
  // A colleague still holds on to the old text once.
  let objections=1,version=1
  behavior.review=()=>objections-->0?'CHANGES_REQUESTED\nThe task says GitHub Pages':'APPROVE\nFine'
  behavior.fix=(input,role)=>({summary:'Revised',files:[{path:'deliverable.md',content:'# Guide '+(++version)}]})
  const from=calls.length
  assert.equal((await act({action:'revise',task:'T001',folder:first,note:'Describe Cloudflare in place of GitHub Pages'})).statusCode,200)
  state=await rest()
  const later=calls.slice(from)
  assert.deepEqual(later.map(c=>c.kind),['fix','review','fix','review'])
  for(const {input} of later){
    assert.match(input,/Changes that the owner asked for[^\n]*\[\{"task":"T001","text":"Describe Cloudflare in place of GitHub Pages"\}\]/)
    assert.match(input,/the latest change of the owner wins/)
  }
  // The colleague's finding is there too, so the correction sees both and knows which one wins.
  assert.match(later[2].input,/The task says GitHub Pages/)
  // A second change joins the first, in order.
  const next=calls.length
  await act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Name the branch'})
  state=await rest()
  assert.match(calls[next].input,/Describe Cloudflare in place of GitHub Pages"\},\{"task":"T001","text":"Name the branch"/)
  // The owner returns to the version from before both changes, so they no longer apply.
  assert.equal((await act({action:'restore',task:'T001',folder:state.items[0].folder,version:first})).statusCode,200)
  assert.deepEqual((await get()).items[0].asked,[])
  // The newer version still knows what it was made for.
  assert.equal((await act({action:'restore',task:'T001',folder:first,version:state.items[0].folder})).statusCode,200)
  assert.deepEqual((await get()).items[0].asked.map(x=>x.text),['Describe Cloudflare in place of GitHub Pages','Name the branch'])
})

test('the changes that the owner asked for are told in the order of time, whichever task they name',()=>{
  const tasks=[['T001',[]],['T002',['T001']],['T003',['T002']],['T004',[]]].map(([id,after])=>({id,after,owner:'technical-writer'}))
  const items=[{id:'T001',asked:[{at:1,text:'a'},{at:4,text:'Use Cloudflare'}]},{id:'T002',asked:[{at:2,text:'Name Netlify'}]},{id:'T003'},{id:'T004',asked:[{at:3,text:'elsewhere'}]}]
  const told=id=>askedOf(tasks.find(t=>t.id===id),tasks,items).map(x=>x.task+' '+x.text)
  assert.deepEqual(told('T002'),['T001 a','T002 Name Netlify','T001 Use Cloudflare'])
  assert.deepEqual(told('T003'),told('T002'))
  assert.deepEqual(told('T001'),['T001 a','T001 Use Cloudflare'])
  assert.equal(wished([]),'')
})

test('a change that the owner asks for while the team is paused comes before any review',async t=>{
  const {start,rest,until,act,calls}=await fixture(t,[['technical-writer',[],'Publishing guide']])
  // One request writes the guide, and then the agreed requests are used up.
  await start({requests:1})
  let state=await rest()
  assert.deepEqual([state.mandate.state,state.mandate.reason,state.mandate.asks],['paused','requests',[]])
  const {folder}=state.items[0]
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Describe Cloudflare'})).statusCode,200)
  state=await rest()
  // Nothing is sent before the owner adds requests, and the request is on record.
  assert.deepEqual([state.mandate.state,calls.length],['paused',1])
  assert.deepEqual(state.items[0].votes.map(v=>[v.role,v.verdict,v.finding]),[['owner','changes','Describe Cloudflare']])
  // A second change for the same version adds to the first one. The same words are not written twice.
  for(const note of ['Name the branch','Describe Cloudflare'])assert.equal((await act({action:'revise',task:'T001',folder,note})).statusCode,200)
  assert.deepEqual((await rest()).items[0].votes.map(v=>v.finding),['Describe Cloudflare\nName the branch'])
  await act({action:'extend',requests:2})
  await until(s=>s.items[0].folder!==folder&&s.items[0].votes.some(v=>v.verdict==='approve'))
  assert.deepEqual(calls.map(c=>c.kind),['draft','fix','review'])
  assert.match(calls[1].input,/"finding":"Describe Cloudflare\\nName the branch"/)
  for(const {input} of calls.slice(1))assert.match(input,/Changes that the owner asked for[^\n]*Describe Cloudflare/)
})

test('a change that the owner asks for is carried out after a build that used all its attempts, or that failed for another reason',async t=>{
  for(const [code,owner,builds,kind] of [['page-overflow','frontend-developer',3,'stuck'],['build-infrastructure','devops-engineer',1,'build']])await t.test(code,async t=>{
    const {uploads,...tools}=hub(n=>n<=builds?{status:'failed',failure:{code,owner,finding:'Finding of the build'}}:{status:'passed',failure:null})
    const {start,until,act,behavior,calls,connect,get}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
    let version=1
    behavior.draft=()=>page(1)
    behavior.fix=()=>page(++version)
    await connect('auto')
    await start({github:'auto',repo:'lunch'})
    let state=await until(s=>s.mandate.phase==='owner')
    // A fault outside the code also gets a task of its own, which waits for the owner too.
    assert.deepEqual([state.mandate.asks.filter(a=>a.task==='T001').map(a=>a.kind),uploads.length],[[kind],builds])
    const before=calls.length,{folder}=state.items[0]
    assert.equal((await act({action:'revise',task:'T001',folder,note:'Use a table for the prices'})).statusCode,200)
    state=await until(s=>s.items[0].folder!==folder&&s.mandate.phase!=='working'||s.mandate.state==='finished','the change')
    // The change comes first. The new version is then built like any other.
    assert.equal(calls[before].kind,'fix')
    assert.match(calls[before].input,/Use a table for the prices/)
    assert.equal(calls[before].input.includes('Finding of the build'),kind==='stuck')
    await until(s=>s.items[0].ci==='passed','a passed build')
    assert.equal(uploads.length,builds+1)
    assert.ok(((await get()).items[0].ciAttempts??0)<=1)
  })
})

test('a change that arrives while the same task is reviewed or corrected still reaches the next version',async t=>{
  for(const during of ['review','fix'])await t.test(during,async t=>{
    const {start,until,act,behavior,calls,get}=await fixture(t,[['technical-writer',[],'Lunch guide']])
    let release,version=1
    const gate=()=>new Promise(go=>{release=go})
    behavior.draft=()=>doc('writer')
    behavior.review=async()=>{if(during==='review'&&version===1)await gate();return version===1&&during==='fix'?'CHANGES_REQUESTED\nMissing prices':'APPROVE\nFine'}
    behavior.fix=async()=>{if(during==='fix'&&version===1)await gate();return {summary:'Revised',files:[{path:'docs/writer.md',content:'# Guide\n\nVersion '+(++version)}]}}
    await start()
    let state=await until(s=>release&&s.queue.some(row=>row.live))
    const {folder}=state.items[0]
    assert.equal((await act({action:'revise',task:'T001',folder,note:'Name the kitchen'})).statusCode,200)
    // A second one before the first is used joins it. Too much text for one correction is refused, and nothing is lost.
    assert.equal((await act({action:'revise',task:'T001',folder,note:'Show the prices'})).statusCode,200)
    for(const n of [1,2,3,4,5])await act({action:'revise',task:'T001',folder,note:n+'x'.repeat(498)})
    assert.equal((await act({action:'revise',task:'T001',folder,note:'y'.repeat(100)})).statusCode,400)
    release()
    state=await until(s=>s.mandate.state==='finished')
    // Nobody reviews the version that was finished meanwhile. It is changed once more first.
    assert.deepEqual(calls.map(c=>c.kind),['draft','review',...(during==='fix'?['fix']:[]),'fix','review'])
    assert.match(calls.filter(c=>c.kind==='fix').at(-1).input,/"finding":"Name the kitchen\\nShow the prices\\n1x+\\n2x+\\n3x+\\n4x+\\n5x+"/)
    assert.equal((await get()).mandate.log.some(e=>e.kind==='dropped'),false)
  })
})

test('a manual correction starts with the change that the owner wrote',async t=>{
  const {start,until,act,behavior,calls,post}=await fixture(t,[['frontend-developer',[],'Lunch page']])
  let version=1
  behavior.draft=()=>page(1)
  behavior.fix=()=>page(++version)
  await start()
  let state=await until(s=>s.mandate.phase==='owner')
  const {folder}=state.items[0]
  await act({action:'stop'})
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Use a table for the prices'})).statusCode,200)
  // The owner goes on without the orchestrator, with the controls below it.
  calls.length=0
  const {ticket,queue}=(await post('/preview',{model:'review',rework:true,focus:'T001',claudeLimit:3})).json()
  assert.deepEqual(queue.map(row=>[row.owner,row.fix]),[['frontend-developer',true],['code-reviewer',false],['qa-engineer',false]])
  assert.equal((await post('/start',{ticket,consent:true})).statusCode,202)
  state=await until(s=>!s.occupied&&s.items[0].folder!==folder)
  assert.deepEqual(calls.map(c=>c.kind),['fix','review','review'])
  // The reviewers of the new version know what the owner asked for.
  for(const {input} of calls)assert.match(input,/Use a table for the prices/)
  assert.deepEqual([state.mandate.state,state.items[0].votes.map(v=>[v.role,v.verdict])],['paused',[['code-reviewer','approve'],['qa-engineer','approve']]])
})

test('a failed check that the tester still corrects is not sent along with the change of the owner',()=>{
  const list=text=>[(({task,...c})=>c)(check(text))]
  const lunch={id:'T001',owner:'frontend-developer',title:'Lunch page',acceptance:'x',after:[],status:'waiting',reason:'Review p',ci:{checks:checksKey(list('5')),action:'rework'}}
  const qa={id:'T002',owner:'qa-engineer',title:'Test the page',acceptance:'x',after:['T001'],status:'waiting',reason:'Review q'}
  const run=(checks,votes)=>assess({tasks:[lunch,qa],brief:'Lunch',tries:{},known:{},retries:2,hub:{mode:'auto',published:{p:'1'},approved:{}},items:[
    {id:'T001',folder:'p',files:['web/page.html'],required:['code-reviewer'],ci:'failed',ciCode:'acceptance',ciAttempts:2,votes:[{role:'code-reviewer',verdict:'approve'},{role:'owner',verdict:'changes'}]},
    {id:'T002',folder:'q',files:['docs/qa.md'],defects:[],required:['code-reviewer'],votes,checks}]}).moves.filter(m=>m.task==='T001')
  assert.deepEqual(run([check('5')],[{role:'code-reviewer',verdict:'approve'}]).map(m=>[m.action,m.from,m.disputed]),[['revise',['owner'],undefined]])
  // The tester corrects its list, or already did. Its old result says nothing about the page.
  for(const votes of [[{role:'owner',verdict:'changes'}],[{role:'code-reviewer',verdict:'approve'}]])
    assert.deepEqual(run([check('4')],votes).map(m=>[m.action,m.from,m.disputed]),[['revise',['owner'],true]])
})

test('an answer never waits for another project, and a paused team takes it without sending a request',async t=>{
  const {start,until,act,behavior,calls,get,post,root,reopen}=await fixture(t,[['frontend-developer',[],'Lunch login page'],['technical-writer',[],'Lunch guide']],{together:1,dinner:[['technical-writer',[],'Dinner guide']]})
  let release
  const gate=()=>new Promise(go=>{release=go})
  behavior.draft=async role=>{if(role==='technical-writer')await gate();return doc(role)}
  // The page waits for the owner while the guide is written.
  await start()
  let state=await until(s=>s.mandate.asks.length===1&&s.queue.some(row=>row.live))
  const {folder}=state.items.find(e=>e.id==='T001'),count=calls.length
  assert.equal((await act({action:'stop'})).statusCode,200)
  state=await get()
  assert.deepEqual([state.mandate.state,state.mandate.closing],['paused',true])
  // The last request is still closing. The answer is kept and says so.
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Bigger buttons'})).statusCode,200)
  assert.deepEqual((await get()).mandate.answers,[{task:'T001',action:'revise'}])
  release()
  state=await until(s=>!s.occupied&&!s.mandate.answers.length,'the answer')
  const wish=s=>s.items.find(e=>e.id==='T001').votes.find(v=>v.role==='owner').finding.split('\n')
  assert.deepEqual([state.mandate.state,state.mandate.closing,wish(state),calls.length],['paused',false,['Bigger buttons'],count])
  // The Office closed before it could use an answer. Opening the project is enough, and still nothing is sent.
  const file=join(root,'office/memory/private/mandate-lunch.json')
  await reopen(()=>writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file,'utf8')),answers:[{action:'revise',task:'T001',folder,note:'Round corners'}]})))
  state=await until(s=>!s.mandate.answers.length,'the kept answer')
  assert.deepEqual([state.mandate.state,wish(state),calls.length],['paused',['Bigger buttons','Round corners'],count])
  // Another project now holds the Office. This answer does not wait for it.
  const scope=(await get('dinner')).mandate.offer.scope
  assert.equal((await post('/mandate',{action:'start',requests:5,antigravity:false,opus:false,scope,consent:true},'dinner')).statusCode,200)
  for(let i=0;i<200&&!(await get('dinner')).queue.some(row=>row.live);i++)await delay(10)
  assert.equal((await act({action:'revise',task:'T001',folder,note:'A table for the prices'})).statusCode,200)
  state=await get()
  assert.deepEqual([state.occupied,state.mandate.answers,wish(state)],[true,[],['Bigger buttons','Round corners','A table for the prices']])
  // This team may continue as well. It says that it waits for its turn, and starts by itself.
  assert.equal((await act({action:'resume',scope:state.mandate.offer.scope})).statusCode,200)
  assert.equal((await get()).mandate.turn,true)
  const sent=calls.length
  release()
  await until(s=>calls.length>sent&&s.items.find(e=>e.id==='T001').folder!==folder,'the change')
  assert.match(calls.find(c=>c.kind==='fix').input,/Bigger buttons\\nRound corners\\nA table for the prices/)
  assert.equal((await get()).mandate.turn,false)
  release()
})

test('an Office that stops at any save continues without losing finished work or paying for it twice',async t=>{
  for(const linked of [false,true])await t.test(linked?'code with uploads and builds':'a document',async t=>{
    let version=1
    const {uploads,...tools}=hub(()=>version===1?{status:'failed',failure:{code:'page-overflow',owner:'frontend-developer',finding:'Scrolls sideways'}}:{status:'passed',failure:null})
    const {start,until,act,behavior,calls,get,root,reopen,connect}=await fixture(t,linked?[['frontend-developer',[],'Lunch page']]:[['technical-writer',[],'Lunch guide']],linked?tools:{})
    behavior.review=()=>version===1&&!linked?'CHANGES_REQUESTED\nMissing prices':'APPROVE\nFine'
    behavior.draft=()=>linked?page(1):doc('writer')
    behavior.fix=()=>linked?page(++version):{summary:'Revised',files:[{path:'docs/writer.md',content:'# Guide\n\nVersion '+(++version)}]}
    if(linked)await connect('auto')
    const places=['office/board','office/memory/private','projects']
    const walk=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+'/'+e.name):[[dir+'/'+e.name,readFileSync(join(root,dir,e.name),'utf8')]])
    // Every file is replaced as a whole, so the Office can stop between two replacements. The disk is copied before each of them.
    const moments=[],replace=fs.renameSync
    const copy=()=>moments.push({files:places.filter(dir=>fs.existsSync(join(root,dir))).flatMap(walk),sent:calls.length,version,sites:uploads.length})
    t.mock.method(fs,'renameSync',(from,to)=>{if(String(to).startsWith(root))copy();replace(from,to)})
    syncBuiltinESMExports()
    t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
    await start(linked?{github:'auto',repo:'lunch'}:{})
    await until(s=>s.mandate.state==='finished')
    copy()
    const total=calls.length
    assert.deepEqual(calls.map(c=>c.kind),linked?['draft','review','review','fix','review','review']:['draft','review','fix','review'])
    t.mock.restoreAll();syncBuiltinESMExports()
    let mended=0
    for(const {files,sent,version:made,sites} of moments){
      const record=JSON.parse(files.find(([name])=>/worker-lunch\.json$/.test(name))?.[1]??'{}')
      await reopen(()=>{
        for(const dir of places)rmSync(join(root,dir),{recursive:true,force:true})
        for(const [name,content] of files){mkdirSync(join(root,name,'..'),{recursive:true});writeFileSync(join(root,name),content)}
      })
      version=made
      uploads.length=sites
      calls.length=0
      let state=await get()
      if(record.saving){
        mended++
        // Finished work is on the board and in the record at once, before anyone continues.
        assert.deepEqual([state.items[0].folder,'saving' in state],[record.saving.entry.folder,false])
      }
      if(state.mandate.state==='none')continue
      for(let i=0;state.mandate.state!=='finished';i++){
        assert.ok(i<8,JSON.stringify(state.mandate))
        // Only a request that was cut off is a question. A task that nobody can continue would be "held".
        for(const ask of state.mandate.asks){assert.equal(ask.kind,'uncertain',JSON.stringify(ask));await act({action:'retry',task:ask.task})}
        if((await get()).mandate.state==='paused')await act({action:'resume',scope:(await get()).mandate.offer.scope})
        state=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'||s.mandate.state==='paused')
      }
      // Only requests whose answers never reached the disk are sent again. Two reviewers may answer at the same time.
      const again=sent+calls.length-total
      assert.ok(again>=0&&again<=(linked?2:1)&&(!record.saving||again===0),JSON.stringify([sent,calls.map(c=>c.kind),!!record.saving]))
    }
    assert.ok(moments.length>15&&mended>=4,JSON.stringify([moments.length,mended]))
  })
})

test('later work hears what the owner changed in the work that it reads',async t=>{
  const {start,rest,until,act,calls,behavior}=await fixture(t,[['security-engineer',[],'Publishing guide'],['technical-writer',['T001'],'Release notes'],['project-manager',[],'Weekly plan']])
  behavior.fix=(input,role)=>({summary:'Revised',files:[{path:'deliverable.md',content:'# Guide 2'}]})
  // The plan and the guide use up the first four requests.
  await start({requests:4})
  let state=await rest()
  assert.ok(!state.items.some(e=>e.id==='T002'))
  await act({action:'revise',task:'T001',folder:state.items.find(e=>e.id==='T001').folder,note:'Describe Cloudflare in place of GitHub Pages'})
  const from=calls.length
  await act({action:'extend',requests:10})
  state=await rest()
  await act({action:'accept',task:'T001',folder:state.items.find(e=>e.id==='T001').folder})
  state=await until(s=>s.mandate.state==='finished')
  const notes=calls.slice(from).filter(c=>c.input.includes('Release notes'))
  assert.deepEqual([...new Set(notes.map(c=>c.kind))],['draft','review'])
  for(const {input} of notes)assert.match(input,/\{"task":"T001","text":"Describe Cloudflare in place of GitHub Pages"\}/)
  // Work that has nothing to do with it is not told.
  assert.ok(!calls.some(c=>c.input.includes('Weekly plan')&&c.input.includes('Changes that the owner asked for')))
})

test('stopping during an upload pushes nothing, and continuing uploads it once',async t=>{
  const {uploads,...tools}=hub()
  let release,entered
  const reached=new Promise(done=>{entered=done}),gate=new Promise(done=>{release=done})
  const upload=tools.githubTools.upload
  tools.githubTools.upload=async(...args)=>{entered();await gate;return upload(...args)}
  const {start,until,act,behavior,connect,flow,get}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  await reached
  assert.equal((await act({action:'stop'})).statusCode,200)
  release()
  let state=await until(s=>s.mandate.log.some(e=>e.kind==='refused'))
  assert.equal(state.mandate.log.find(e=>e.kind==='refused').reason,'stopped')
  assert.equal(flow.board().projects[0].repo,undefined)
  assert.equal((await act({action:'resume',scope:(await get()).mandate.offer.scope})).statusCode,200)
  await until(s=>s.mandate.state==='finished')
  assert.equal(uploads.length,2)
})

test('uploads and automatic acceptance skip files that no check can cover, and guarded code',()=>{
  const row=(owner,title,files)=>({tasks:[{id:'T001',owner,title,acceptance:'Works',after:[],status:'waiting',reason:'Review f'}],brief:'Team lunch',retries:2,
    hub:{mode:'auto'},items:[{id:'T001',folder:'f',files,required:['code-reviewer'],votes:[{role:'code-reviewer',verdict:'approve'}],revisions:0}]})
  const outcome=(...args)=>{const {moves,asks}=assess(row(...args));return [moves.map(m=>m.action),asks.map(a=>[a.kind,!!a.publish])]}
  assert.deepEqual(outcome('backend-developer','Lunch list',['web/a.js']),[['publish'],[]])
  assert.deepEqual(outcome('backend-developer','Lunch list',['web/a.js','db/a.sql']),[[],[['code',false]]])
  for(const title of ['Build the login page','Add admin access control','Store employee salaries','صفحة تسجيل الدخول','كشف المرتبات'])
    assert.deepEqual(outcome('frontend-developer',title,['web/a.js']),[[],[['sensitive',true]]],title)
  assert.deepEqual(outcome('frontend-developer','قايمة مرتبة بشكل طبيعي',['web/a.js']),[['publish'],[]])
  // The owner asked for a login after the task was written. The title still says Lunch list.
  const later=(more,hub={})=>{
    const state=row('frontend-developer','Lunch list',['web/a.js'])
    Object.assign(state.items[0],{guarded:true,...more});Object.assign(state.hub,hub)
    const {moves,asks}=assess(state)
    return [moves.map(m=>m.action),asks.map(a=>[a.kind,!!a.publish])]
  }
  assert.deepEqual(later(),[[],[['sensitive',true]]])
  assert.deepEqual(outcome('frontend-developer','Lunch list',['web/a.js']),[['publish'],[]])
  assert.deepEqual(later({ci:'passed'}),[[],[['sensitive',false]]])
  // A failed acceptance check on a changed repository can still go back to its tester, and a list in correction holds nobody up.
  const failed=later({guarded:false,ci:'failed',ciCode:'acceptance',ciFailed:[1],ciLoose:'commit'})
  assert.deepEqual(failed,[[],[['build',false]]])
  // The approval of the owner covers one version, and the build after it still ends with their decision.
  assert.deepEqual(later({},{approved:{f:true}}),[['publish'],[]])
  assert.deepEqual(later({},{approved:{older:true}}),[[],[['sensitive',true]]])
})

test('switching uploads off during an upload pushes nothing',async t=>{
  const {uploads,...tools}=hub()
  let release,entered
  const reached=new Promise(done=>{entered=done}),gate=new Promise(done=>{release=done})
  const upload=tools.githubTools.upload
  tools.githubTools.upload=async(...args)=>{entered();await gate;return upload(...args)}
  const {start,until,act,behavior,connect,flow}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  await reached
  assert.equal((await act({action:'github',github:'off',repo:''})).statusCode,200)
  release()
  const state=await until(s=>s.mandate.phase==='owner'&&s.mandate.log.some(e=>e.kind==='refused'))
  assert.equal(state.mandate.log.find(e=>e.kind==='refused').reason,'stopped')
  assert.equal(state.mandate.asks[0].kind,'code')
  assert.equal(flow.board().projects[0].repo,undefined)
})

test('a build that needs a missing file lets the developer add it',async t=>{
  const {uploads,...tools}=hub(n=>n===1?{status:'failed',failure:{code:'page-missing',owner:'frontend-developer',finding:'Add the file'}}:{status:'passed',failure:null})
  const {start,until,behavior,connect}=await fixture(t,[['frontend-developer',[],'Lunch page']],tools)
  behavior.draft=()=>page(1)
  behavior.fix=()=>{
    const reply=page(2)
    return {...reply,files:[...reply.files,{path:'web/app.css',content:'h1{color:teal}'}]}
  }
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  assert.ok(uploads[1].files['web/app.css'])
})

const form=(version,tail='')=>({summary:'Page',files:[{path:'web/page.html',content:'<input id="n"><p id="sum"></p><!-- '+version+' -->'+tail}]})
const check=(text,about='Adds the lunch prices')=>({task:'T001',page:'web/page.html',about,steps:[{do:'type',id:'n',text:'2'},{do:'shows',id:'sum',text}]})
const checked=(checks,version=1)=>({...report([],version),checks})
const builds=(...failures)=>{
  const tools=hub(),runs=[]
  return {...tools,runs,readBuild:async input=>{
    const checks=failures[runs.length]
    runs.push(input.manifest)
    return {...await tools.readBuild(input),...(input.manifest.checks?{checks:input.manifest.checks}:{}),
      ...(checks?{status:'failed',failure:{code:'acceptance',owner:'frontend-developer',finding:'General',checks}}:{status:'passed',failure:null})}
  }}
}

test('the approved acceptance checks run on the page, and a failed one goes back to the developer',async t=>{
  // The plain build passes, the first acceptance run fails, the corrected page passes with the same checks.
  const {uploads,runs,...tools}=builds(null,[1],null)
  const {start,until,behavior,calls,connect,task}=await fixture(t,flowRows,tools)
  let version=1
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):checked([check('4')],++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'||s.mandate.state==='paused')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  const sent=uploads.map(u=>JSON.parse(u.files['ci/acceptance.json']))
  assert.deepEqual(sent.map(x=>x.length),[0,1,0,1])
  assert.deepEqual(sent[1],[{page:'web/page.html',about:'Adds the lunch prices',steps:check('4').steps}])
  const fix=calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer')
  assert.equal(fix.length,1)
  assert.match(fix[0].input,/Adds the lunch prices.{0,80}#sum must show/)
  assert.doesNotMatch(JSON.stringify(task('T001').ci),/"finding":"General"/)
  assert.match(calls.find(c=>c.kind==='draft'&&c.role==='qa-engineer').input,/"checks"/)
  assert.match(calls.find(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')).input,/Adds the lunch prices/)
  const page=end.items.find(e=>e.id==='T001')
  assert.deepEqual([page.tests.map(c=>c.about),!!page.ciRan],[['Adds the lunch prices'],true])
  assert.equal(task('T001').ci.resolvedCode,'acceptance')
  const last=end.mandate.log.filter(e=>e.kind==='built').at(-1)
  assert.deepEqual([last.reason,last.tests],['passed',1])
})

// Stands in for the browser. The page of these tests shows the sum that its own comment names.
const shown=text=>({files,checks})=>Object.fromEntries(checks.map(c=>{
  const sum=text(files.find(f=>f.path===c.page).content),at=c.steps.findIndex(s=>s.do==='shows'&&s.text!==sum)
  return [checkId(c),at<0?{}:{step:at+1,sees:'text',text:sum}]
}))
const right=content=>content.includes('<!-- 1 -->')?'5':'4'

test('a check that fails on this computer is looked at again, then sent to the developer with what the page showed',async t=>{
  const {start,until,behavior,calls}=await fixture(t,flowRows)
  let version=1
  behavior.trial=shown(right)
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):role==='qa-engineer'?checked([check('4')],++version):report([],++version)
  await start()
  const tester=calls=>calls.filter(c=>c.role==='qa-engineer'&&c.kind!=='review'&&!c.input.includes('First line exactly'))
  let state=await until(()=>calls.some(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')))
  // The same tester answers twice, and the second time with the value that the page really showed.
  const [first,again]=tester(calls)
  assert.doesNotMatch(first.input,/The Office ran your checks/)
  assert.ok(again.input.startsWith(first.input))
  assert.match(again.input,/Your earlier answer \(data\): \{"summary":"Report"/)
  assert.match(again.input,/These failed \(data\): \["web\/page\.html \(Adds the lunch prices\): type \\"2\\" into #n, then #sum must show \\"4\\", but it shows \\"5\\""\]/)
  assert.match(again.input,/never from what the page does/)
  // The reviewer of the report starts from the same fact.
  assert.match(calls.find(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')).input,/The Office ran 1 acceptance check of the tester on the delivered page.*Failed \(data\).*Request changes when the check is wrong/)
  state=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  const fix=calls.find(c=>c.kind==='fix'&&c.role==='frontend-developer')
  assert.match(fix.input,/Measured by the Office in a browser: the page does not pass this check\. web\/page\.html \(Adds the lunch prices\).*but it shows/)
  // The corrected page is tested again. This time every check passes, so one request is enough.
  assert.equal(tester(calls).length,3)
  const page=state.items.find(e=>e.id==='T001'),qa=state.items.find(e=>e.id==='T002')
  assert.deepEqual([page.proof,qa.checks,qa.defects],[[{page:'web/page.html',about:'Adds the lunch prices',steps:check('4').steps,ran:true}],[{...check('4'),ran:true}],[]])
  assert.equal(page.ran,undefined)
  assert.equal(state.mandate.used,calls.length)
})

test('a wrong check is corrected before anyone acts on it, and the reviewer learns that it changed',async t=>{
  const {start,until,behavior,calls}=await fixture(t,flowRows)
  behavior.trial=shown(()=>'4')
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check(calls.at(-1).input.includes('The Office ran your checks')?'4':'5')]):report([])
  await start()
  const state=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  assert.equal(calls.filter(c=>c.kind==='fix').length,0)
  assert.equal(calls.filter(c=>c.role==='qa-engineer'&&c.kind==='draft').length,2)
  assert.deepEqual(state.items.find(e=>e.id==='T002').checks,[{...check('4'),ran:true}])
  const read=calls.find(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')).input
  assert.match(read,/The Office ran 1 acceptance check of the tester on the delivered page, with the same steps as the build\. All of them passed\./)
  assert.match(read,/changed or removed these checks, and the page does not pass them \(data\): \["web\/page\.html.*must show \\"5\\", but it shows \\"4\\""\]/)
})

test('a failed check stays known when its words are unusual or a later trial breaks off',async t=>{
  const cases={
    'marks between two directions':[()=>shown(()=>'\u20665\u2069'),/must show "4", but it shows "5"$/],
    'words like a credential':[()=>shown(()=>'-----BEGIN PRIVATE KEY'),/must show "4", but what the page has there looks like a credential, so it is not repeated$/],
    'a trial that breaks off':[()=>{let runs=0;return input=>{if(++runs>1)throw Error('camera');return shown(()=>'5')(input)}},/must show "4", but it shows "5"$/]
  }
  for(const [name,[trial,said]] of Object.entries(cases))await t.test(name,async t=>{
    const {start,until,behavior,calls}=await fixture(t,flowRows)
    behavior.trial=trial()
    behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
    behavior.fix=()=>new Promise(()=>{})
    await start()
    const state=await until(()=>calls.some(c=>c.kind==='fix')),qa=state.items.find(e=>e.id==='T002')
    // The tester looked twice, the reviewer read the fact, and the developer gets it.
    assert.equal(calls.filter(c=>c.role==='qa-engineer'&&c.kind==='draft').length,2)
    assert.match(calls.find(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')).input,/The Office ran 1 acceptance check.*Failed \(data\)/)
    assert.deepEqual([qa.defects.length,qa.checks[0].ran],[1,false])
    assert.match(qa.defects[0].text,said)
    assert.match(calls.find(c=>c.kind==='fix').input,/Measured by the Office in a browser/)
  })
})

test('a later report that bends a check to the page is told to the reviewer, and a copied line is not measured again',async t=>{
  const {start,until,behavior,calls}=await fixture(t,flowRows)
  let version=1
  // The page never shows the right sum. The tester gives in when it tests the second version.
  behavior.trial=shown(()=>'5')
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
  behavior.fix=(input,role)=>role==='frontend-developer'?form(++version):role==='qa-engineer'?{...checked([check('5')],++version),defects:[{task:'T001',text:'Measured by the Office in a browser: the page does not pass this check. Old'}]}:report([],++version)
  await start()
  const bent=c=>c.kind==='review'&&c.input.includes('and the page does not pass them')
  const state=await until(()=>calls.some(bent)),{input}=calls.find(bent)
  assert.match(input,/The Office ran 1 acceptance check of the tester on the delivered page.*All of them passed\./)
  assert.match(input,/changed or removed these checks, and the page does not pass them \(data\): \["web\/page\.html \(Adds the lunch prices\): type \\"2\\" into #n, then #sum must show \\"4\\", but it shows \\"5\\""\]/)
  // This trial knows better than the line that the tester carried over.
  assert.deepEqual(state.items.find(e=>e.id==='T002').defects,[])
})

test('a check that a report bends stays in view until its reviewers approve the change',async t=>{
  const {start,until,act,behavior,calls}=await fixture(t,flowRows)
  let version=1,refused=0
  const bent=c=>c.kind==='review'&&c.input.includes('and the page does not pass them'),bends=()=>calls.filter(bent).length
  behavior.trial=shown(()=>'5')
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
  behavior.fix=(input,role)=>role==='frontend-developer'?form(++version):role==='qa-engineer'?checked([check('5')],++version):report([],++version)
  behavior.review=input=>bent({kind:'review',input})&&!refused++?'CHANGES_REQUESTED\nThe page is wrong, not the check':'APPROVE\nGood'
  await start()
  // The tester keeps the bent check in its next report. The reviewer reads the earlier one again and accepts the change.
  let state=await until(s=>s.mandate.phase==='owner'&&bends()>1)
  assert.equal(bends(),2)
  assert.equal(state.items.find(e=>e.id==='T002').removed,undefined)
  const {folder}=state.items.find(e=>e.id==='T001'),before=calls.length
  assert.equal((await act({action:'revise',task:'T001',folder,note:'Another colour'})).statusCode,200)
  state=await until(s=>s.mandate.phase==='owner'&&s.items.find(e=>e.id==='T001').folder!==folder&&calls.slice(before).some(c=>c.kind==='review'&&c.input.includes('Recorded browser checks')))
  assert.equal(bends(),2)
})

test('without a browser a copied line stays as the word of the tester',async t=>{
  const {start,until,behavior}=await fixture(t,flowRows)
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?{...checked([check('4')]),defects:[{task:'T001',text:'Measured by the Office in a browser: the page does not pass this check. Sum'}]}:report([])
  behavior.fix=()=>new Promise(()=>{})
  await start()
  const state=await until(s=>s.items.some(e=>e.id==='T002'))
  assert.deepEqual(state.items.find(e=>e.id==='T002').defects,[{task:'T001',text:'the page does not pass this check. Sum'}])
})

test('a result counts only while the code beside the page is the same',async t=>{
  const {start,until,behavior,act}=await fixture(t,[['frontend-developer',[],'Lunch page'],['backend-developer',[],'Price list'],['qa-engineer',['T001'],'Test the page']])
  const prices=version=>({summary:'Prices',files:[{path:'web/prices.js',content:'const prices='+version+'\n'}]})
  const tried=[]
  behavior.trial=input=>{tried.push(input.files.map(f=>f.path).sort());return shown(()=>'4')(input)}
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='backend-developer'?prices(1):checked([check('4')])
  behavior.fix=()=>prices(2)
  await start()
  // Code that never ran on GitHub waits for the owner.
  let state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks.length===2)
  assert.deepEqual([tried.at(-1),state.items.find(e=>e.id==='T001').proof[0].ran],[['web/page.html','web/prices.js'],true])
  assert.equal(state.items.find(e=>e.id==='T001').ranWith,undefined)
  assert.equal((await act({action:'revise',task:'T002',folder:state.items.find(e=>e.id==='T002').folder,note:'New prices'})).statusCode,200)
  state=await until(s=>s.items.find(e=>e.id==='T002').files[0]&&s.items.find(e=>e.id==='T002').versions?.length)
  assert.equal(state.items.find(e=>e.id==='T001').proof[0].ran,undefined)
})

test('a result does not count for code that arrived beside the page while it ran',async t=>{
  const {start,until,get,behavior}=await fixture(t,[['frontend-developer',[],'Lunch page'],['backend-developer',[],'Price list'],['qa-engineer',['T001'],'Test the page']])
  const prices=version=>({summary:'Prices',files:[{path:'web/prices.js',content:'const prices='+version+'\n'}]}),used=[],place=s=>s.items.find(e=>e.id==='T002').folder
  let begin,refused=0
  const begun=new Promise(resolve=>{begin=resolve})
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='backend-developer'?prices(1):checked([check('4')])
  behavior.review=input=>input.includes('Price list')&&!refused++?'CHANGES_REQUESTED\nWrong':'APPROVE\nGood'
  // The prices are corrected while the page is tried with the old ones.
  behavior.fix=async()=>{await begun;return prices(2)}
  behavior.trial=async input=>{
    const old=place(await get())
    used.push(input.files.find(f=>f.path==='web/prices.js').content)
    begin()
    await until(s=>place(s)!==old)
    return shown(()=>'4')(input)
  }
  await start()
  const state=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks.length===2)
  assert.deepEqual([used,state.items.find(e=>e.id==='T001').proof[0].ran],[['const prices=1\n'],undefined])
})

test('a second answer that is broken or drops its checks never replaces the first, and the limit is kept',async t=>{
  for(const second of ['No answer',{...report([],2),checks:[]}]){
    const {start,until,behavior,calls}=await fixture(t,flowRows)
    behavior.trial=shown(()=>'5')
    behavior.draft=role=>role==='frontend-developer'?form(1):role!=='qa-engineer'?report([]):calls.at(-1).input.includes('The Office ran your checks')?second:checked([check('4')])
    behavior.fix=()=>new Promise(()=>{})
    await start()
    const state=await until(()=>calls.some(c=>c.kind==='fix'))
    const qa=state.items.find(e=>e.id==='T002')
    assert.deepEqual([qa.checks.map(c=>[c.steps[1].text,c.ran,c.step,c.sees,c.text]),qa.defects.length],[[['4',false,2,'text','5']],1])
    assert.equal(calls.filter(c=>c.role==='qa-engineer'&&c.kind==='draft').length,2)
  }
  // Page, its review and the test use up the limit, so the tester is not asked again. The defect is still recorded.
  const {start,until,behavior,calls}=await fixture(t,flowRows)
  behavior.trial=shown(()=>'5')
  behavior.draft=role=>role==='frontend-developer'?form(1):checked([check('4')])
  await start({requests:3})
  const state=await until(s=>!s.occupied&&s.mandate.state!=='active'||s.mandate.phase==='owner')
  assert.deepEqual(calls.map(c=>[c.kind,c.role]).filter(([kind])=>kind==='draft'),[['draft','frontend-developer'],['draft','qa-engineer']])
  assert.equal(state.mandate.used,3)
  assert.match(state.items.find(e=>e.id==='T002').defects[0].text,/^Measured by the Office/)
})

test('a check that is wrong itself is corrected by the tester when the owner says so',async t=>{
  const {uploads,runs,...tools}=builds(null,[1],null,[1],null,[1],null)
  const {start,until,behavior,calls,connect,act}=await fixture(t,flowRows,tools)
  let version=1,expected='5'
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('5')]):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):checked([check(expected)],++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const asked=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  assert.equal(asked.mandate.phase,'owner',JSON.stringify(asked.mandate))
  const ask=asked.mandate.asks.find(a=>a.task==='T001')
  assert.deepEqual([ask.kind,ask.detail,ask.retest],['stuck','acceptance',true])
  assert.deepEqual(asked.items.find(e=>e.id==='T001').ciFailed,[1])
  const before=calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').length
  expected='4'
  assert.equal((await act({action:'retest',task:'T001',folder:'other'})).statusCode,409)
  assert.equal((await act({action:'retest',task:'T001',folder:ask.folder})).statusCode,200)
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'||s.mandate.state==='paused')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  assert.equal(calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').length,before)
  const asks=calls.filter(c=>c.kind==='fix'&&c.role==='qa-engineer').at(-1).input
  assert.match(asks,/The owner says that these browser checks are wrong.*remove a check that no criterion asks for.*#sum must show/)
  assert.doesNotMatch(asks,/Correct the page so that each one passes/)
  assert.equal(JSON.parse(uploads.at(-1).files['ci/acceptance.json'])[0].steps[1].text,'4')
})

test('without automatic upload the owner approves the upload that carries the checks',async t=>{
  const {uploads,runs,...tools}=builds()
  const {start,until,rest,behavior,connect,act}=await fixture(t,flowRows,tools)
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('4')]):report([])
  await connect('ask')
  await start({github:'ask',repo:'lunch'})
  const state=await rest(),ask=state.mandate.asks[0]
  assert.deepEqual([ask.kind,ask.publish],['code',true])
  assert.deepEqual(ask.tests,[{page:'web/page.html',about:'Adds the lunch prices',steps:check('4').steps}])
  // The answer has to name the checks that the owner saw.
  for(const checks of ['','0'.repeat(32)])assert.notEqual((await act({action:'publish',task:ask.task,folder:ask.folder,checks})).statusCode,200)
  assert.equal(uploads.length,0)
  assert.equal((await act({action:'publish',task:ask.task,folder:ask.folder,checks:ask.checks})).statusCode,200)
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.state==='paused')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  // One approval, one upload: the revision together with its approved checks.
  assert.equal(uploads.length,1)
  assert.equal(JSON.parse(uploads.at(-1).files['ci/acceptance.json']).length,1)
})

test('removing a wrong check needs a plain build again, not another change to the page',async t=>{
  const {uploads,runs,...tools}=builds(null,[1],null,[1],null,[1],null)
  const {start,until,behavior,calls,connect,act}=await fixture(t,flowRows,tools)
  let version=1,list=[check('5')]
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked(list):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):checked(list,++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const asked=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active'),ask=asked.mandate.asks[0]
  assert.equal(ask.retest,true,JSON.stringify(asked.mandate))
  const before=calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').length
  list=[]
  await act({action:'retest',task:'T001',folder:ask.folder})
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'||s.mandate.state==='paused')
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  assert.equal(calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').length,before)
  assert.deepEqual(JSON.parse(uploads.at(-1).files['ci/acceptance.json']),[])
})

test('code whose recorded checks never ran waits for the owner',async t=>{
  const {uploads,runs,...tools}=builds()
  const {start,until,behavior,connect,act}=await fixture(t,flowRows,tools)
  let version=1
  const flawed=()=>({...checked([check('4')],++version),defects:[{task:'T001',text:'The title is unclear'}]})
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?flawed():report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):role==='qa-engineer'?flawed():report([],++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  let state=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  const ask=state.mandate.asks.find(a=>a.kind==='defects')
  assert.ok(ask,JSON.stringify(state.mandate))
  await act({action:'known',task:ask.task,folder:ask.folder})
  state=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'&&!s.mandate.asks.some(a=>a.kind==='defects'))
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.tests.length]),[['T001','unproven',1]])
  assert.equal(uploads.some(u=>u.manifest.checks),false)
  await act({action:'accept',task:'T001',folder:state.mandate.asks[0].folder})
  assert.equal((await until(s=>s.mandate.state==='finished'||s.mandate.state==='paused')).mandate.state,'finished')
})

test('a failed check that is no longer on record never sends the page back',()=>{
  const list=text=>[(({task,...c})=>c)(check(text))]
  const page={id:'T001',owner:'frontend-developer',title:'Lunch page',acceptance:'x',after:[],status:'waiting',reason:'Review p',ci:{checks:checksKey(list('5')),action:'rework'}}
  const qa={id:'T002',owner:'qa-engineer',title:'Test the page',acceptance:'x',after:['T001'],status:'waiting',reason:'Review q'}
  const vote=[{role:'code-reviewer',verdict:'approve'}],base={required:['code-reviewer'],votes:vote}
  const run=(report,{tries={},known={},row={},title}={})=>assess({tasks:[{...page,...(title?{title}:{})},qa],brief:'Lunch',tries,known,retries:2,hub:{mode:'auto',published:{p:'1'},approved:{}},
    items:[{...base,id:'T001',folder:'p',files:['web/page.html'],ci:'failed',ciCode:'acceptance',...row},{...base,id:'T002',folder:'q',files:['docs/qa.md'],defects:[],...report}]})
  const steps=plan=>plan.moves.filter(m=>m.task==='T001'||m.fixes).map(m=>m.action)
  assert.deepEqual(steps(run({checks:[check('5')]})),['revise'])
  // Removed or corrected checks need another build, also after a refused upload forgot the local copy.
  assert.deepEqual(steps(run({checks:[]})),['publish'])
  assert.deepEqual(steps(run({checks:[check('4')]})),['publish'])
  // A corrected report with a defect returns that defect, not the old result.
  const flawed={checks:[check('4')],defects:[{task:'T001',text:'Unclear title'}]}
  assert.deepEqual(steps(run(flawed)),['return'])
  assert.deepEqual(steps(run(flawed,{known:{q:true}})),['publish'])
  const returned={votes:[...vote,{role:'tester',verdict:'changes'}]}
  const again=run(flawed,{row:returned}).moves.find(m=>m.task==='T001')
  assert.deepEqual([again.action,again.from,again.disputed],['revise',['tester'],true])
  assert.equal(run(flawed,{row:{...returned,revisions:2}}).asks[0].kind,'stuck')
  assert.deepEqual(steps(run({checks:[check('4')],votes:[]})),[])
  // Sensitive code says so when its checks never ran.
  const plain={...page.ci};delete page.ci.checks
  const ask=run(flawed,{known:{q:true},title:'Login page',row:{ci:'passed',ciCode:undefined}}).asks.find(a=>a.task==='T001')
  assert.deepEqual([ask.kind,ask.unrun,ask.tests.length],['sensitive',true,1])
  page.ci=plain
})

test('a corrected test report can return a different defect without the old result',async t=>{
  const {uploads,runs,...tools}=builds(null,[1],null,[1],null,[1],null)
  const {start,until,behavior,calls,connect,act}=await fixture(t,flowRows,tools)
  let version=1,reply=()=>checked([check('5')],++version)
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?checked([check('5')]):report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):reply()
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const ask=(await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')).mandate.asks[0]
  assert.equal(ask.retest,true)
  // The developer used both attempts, so the owner gives one more instruction after the retest.
  let turn=0
  reply=()=>({...checked([check('4')],++version),defects:turn++?[]:[{task:'T001',text:'The label is unclear'}]})
  await act({action:'retest',task:'T001',folder:ask.folder})
  const next=await until(s=>s.mandate.state==='finished'||s.mandate.phase==='owner'&&!s.mandate.asks.some(a=>a.retest))
  const open=next.mandate.asks.find(a=>a.kind==='defects')
  assert.ok(open,JSON.stringify(next.mandate))
  await act({action:'fix',task:open.task,folder:open.folder})
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.state==='paused'||s.mandate.phase==='owner'&&!s.mandate.asks.some(a=>a.kind==='defects'))
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  const fix=calls.filter(c=>c.kind==='fix'&&c.role==='frontend-developer').at(-1).input
  assert.match(fix,/The label is unclear/)
  assert.doesNotMatch(fix,/The browser ran the acceptance checks/)
})

test('a tester that answers with repaired code still delivers only the report',async t=>{
  const {start,until,behavior,calls}=await fixture(t,flowRows)
  const defect={task:'T001',text:'The total is wrong'}
  let version=1,asked=0
  behavior.draft=role=>role==='frontend-developer'?page(1):role==='qa-engineer'?report([defect]):report([])
  // The reviewer confuses the reported defect with a problem in the report.
  behavior.review=input=>input.includes('Recorded defects: [{')&&!asked++?'CHANGES_REQUESTED\nRepair the total in the page':'APPROVE\nMeets the criterion'
  behavior.fix=(_,role)=>{
    if(role==='frontend-developer')return page(++version)
    const reply=report(version===1?[defect]:[],version+10)
    return version===1?{...reply,files:[...reply.files,...page(9).files]}:reply
  }
  await start()
  const end=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  assert.deepEqual(end.mandate.asks.map(a=>[a.task,a.kind]),[['T001','code']],JSON.stringify(end.mandate))
  assert.deepEqual(end.items.find(e=>e.id==='T002').files,['docs/qa.md'])
  assert.equal(calls.some(c=>c.kind==='fix'&&c.role==='frontend-developer'&&c.input.includes('The total is wrong')),true)
  assert.match(calls.find(c=>c.kind==='review'&&c.input.includes('Recorded defects')).input,/a correct listed defect is a reason to approve/)
  assert.match(calls.find(c=>c.kind==='fix'&&c.role==='qa-engineer').input,/never return it or repair it/)
})

test('code next to a test report is reported, and never hides behind an empty defect list',()=>{
  const reply=(defects,...extra)=>JSON.stringify({...report(defects),summary:'I fixed the total',files:[...report(defects).files,...extra]})
  const code={path:'app.js',content:'let a=1'},defects=[{task:'T001',text:'The total is wrong'}]
  const kept=parseFiles(reply(defects,code),false,()=>false,true)
  assert.deepEqual(kept.files.map(f=>f.path),['docs/qa.md'])
  assert.match(kept.summary,/nothing was repaired: app\.js/)
  assert.equal(kept.summaryDetail,'I fixed the total')
  const fails=(...args)=>assert.throws(()=>parseFiles(...args),e=>/readonly|path/.test(e.reason??e.message))
  fails(reply([],code),false,()=>false,true)
  fails(reply(undefined,code),false,()=>false,true)
  fails(reply(defects,{path:'../app.js',content:'let a=1'}),false,()=>false,true)
  fails(reply(defects,code),false,()=>false)
  assert.equal(parseFiles(reply([],code),true,()=>false,true).files.length,2)
})

test('a revised test report cannot drop its acceptance checks',async t=>{
  const {uploads,runs,...tools}=builds()
  const {start,until,behavior,connect,act}=await fixture(t,flowRows,tools)
  let version=1,list=[]
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?{...checked([check('4')]),defects:[{task:'T001',text:'The title is unclear'}]}:report([])
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):role==='qa-engineer'?checked(list,++version):report([],++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const asked=await until(s=>s.mandate.phase==='owner'||s.mandate.state!=='active')
  assert.deepEqual(asked.mandate.asks.filter(a=>a.task==='T002').map(a=>[a.kind,a.detail]),[['stuck','repeat']],JSON.stringify(asked.mandate))
  assert.equal(asked.mandate.log.filter(e=>e.kind==='failed'&&e.task==='T002'&&e.reason==='unchecked').length,2)
  assert.equal(uploads.some(u=>u.manifest.checks),false)
  list=[check('4')]
  await act({action:'retry',task:'T002'})
  const end=await until(s=>s.mandate.state==='finished'||s.mandate.state==='paused'||s.mandate.phase==='owner'&&!s.mandate.asks.some(a=>a.task==='T002'))
  assert.equal(end.mandate.state,'finished',JSON.stringify(end.mandate))
  assert.equal(JSON.parse(uploads.at(-1).files['ci/acceptance.json']).length,1)
})

test('every page keeps its own acceptance checks, also in a manual revision',async t=>{
  const row=(task,text='4')=>({...check(text),task}),source=(task,file='web/page.html')=>({task,files:[{path:file,text:''}]})
  const both=[row('T001'),row('T002')],pages=[source('T001'),source('T002')]
  assert.deepEqual(dropped(both,[row('T001')],pages),['T002'])
  assert.deepEqual(dropped(both,[row('T001','5'),row('T002','6')],pages),[])
  assert.deepEqual(dropped(both,[row('T001')],[source('T001'),source('T002','app.js')]),[])
  assert.deepEqual(dropped(undefined,[],pages),[])

  const {uploads,runs,...tools}=builds()
  const {start,until,behavior,connect,act,post,get}=await fixture(t,flowRows,tools)
  let version=1
  behavior.draft=role=>role==='frontend-developer'?form(1):role==='qa-engineer'?{...checked([check('4')]),defects:[{task:'T001',text:'The title is unclear'}]}:report([])
  // The changed page makes the report out of date, so a manual run may revise it.
  behavior.fix=(_,role)=>role==='frontend-developer'?form(++version):checked([],++version)
  await connect('auto')
  await start({github:'auto',repo:'lunch'})
  const asked=await until(s=>s.mandate.phase==='owner'&&s.mandate.asks.some(a=>a.task==='T002'))
  // A manual run needs the page to be accepted first.
  assert.equal((await act({action:'accept',task:'T001',folder:asked.items.find(e=>e.id==='T001').folder})).statusCode,200)
  assert.equal((await act({action:'stop'})).statusCode,200)
  await until(s=>s.mandate.state==='paused'&&!s.occupied)
  const plan=(await post('/preview',{model:'review',focus:'T002',rework:true,claudeLimit:3})).json()
  assert.ok(plan.ticket,JSON.stringify(plan))
  const before=(await get()).items.find(e=>e.id==='T002').folder
  const begun=await post('/start',{ticket:plan.ticket,consent:true})
  assert.equal(begun.statusCode,202,begun.body)
  const item=(await until(s=>!s.occupied&&s.items.find(e=>e.id==='T002').folder!==before)).items.find(e=>e.id==='T002')
  assert.equal(item.checks.length,1)
})

test('a workshop page without an approved design waits for the owner after its tests, and never blocks them',()=>{
  const row=(id,owner,after,status='waiting')=>({id,owner,after,status,title:'Lunch '+id,acceptance:'Works',...(status==='waiting'?{reason:'Review f'+id}:{})})
  const votes=[{role:'code-reviewer',verdict:'approve'}]
  const page={id:'T001',folder:'fT001',files:['index.html'],required:[],votes,ci:'passed',workshop:2}
  const report={id:'T002',folder:'fT002',files:['docs/test.md'],required:[],votes,defects:[]}
  const run=(tasks,items,extra={})=>{const r=assess({tasks,brief:'Lunch',items,recovery:[],workshop:true,...extra});return [r.moves.map(m=>[m.action,m.task]),r.asks.map(a=>[a.task,a.kind])]}
  const site=[row('T001','frontend-developer',[]),row('T002','qa-engineer',['T001'],'todo')],tested=[site[0],row('T002','qa-engineer',['T001'])]
  // The tester starts first, so the owner sees a page that was tested.
  assert.deepEqual(run(site,[page]),[[['draft','T002']],[]])
  assert.deepEqual(run(tested,[page,report])[1],[['T001','look']])
  // Also when a later mandate has the workshop switched off.
  assert.deepEqual(run(tested,[page,report],{workshop:false})[1],[['T001','look']])
  // A page from a text reply, and one built on an approved design, are accepted by the build as before.
  assert.deepEqual(run(tested,[{...page,workshop:undefined},report])[0],[['accept','T001']])
  const designed=[row('T000','ui-ux-designer',[],'done'),{...tested[0],after:['T000']},tested[1]]
  assert.deepEqual(run(designed,[page,report]),[[['accept','T001']],[]])
  // Recorded checks still run on the page before the owner is asked.
  const checks=[{task:'T001',page:'index.html',about:'title',steps:[{do:'shows',id:'title'}]}]
  assert.deepEqual(run(tested,[page,{...report,checks}],{hub:{mode:'auto',published:{fT001:'a'}}})[0],[['publish','T001']])
})
