import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {path} from '../scripts/common.mjs'

const brief='A clinic page where patients book a visit'
const input={id:'clinic',brief,lang:'en',strategy:'balanced',mode:'hybrid',ai:true,consent:true}
const claude={plan:'opus',review:'sonnet'}
const models={plan:'opus',review:'agy:gemini-4-hydrogen-medium'}
const question={question:'Who books?',why:'It decides the screens',options:['Patients','Reception'],recommended:1}
const task=(owner,title,after=[])=>({title,owner,acceptance:'Booking 10:00 twice shows a clear message',reason:'Fits one delivery',after})
const plan=(tasks=[task('backend-developer','Booking service'),task('frontend-developer','Booking screen',[0]),task('qa-engineer','Test booking',[0,1])])=>
  JSON.stringify({stack:{choice:'Node.js 22 without packages',reason:'The build can test it',alternative:'.NET, more files'},tasks,later:['Monthly reports']})
const approve='{"verdict":"approve","findings":[]}'

async function office(t,replies,{workshop=true}={}){
  const root=mkdtempSync(path('planning-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const file of ['apps/api/src','scripts','office/company.json','office/agents','office/skills','office/routing.json'])cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[],tasks:[]}))
  const {registerPlanner}=await import(pathToFileURL(join(root,'apps/api/src/planner.mjs')).href)
  const {board}=await import(pathToFileURL(join(root,'scripts/workflow.mjs')).href)
  const handlers={},sent=[]
  const app={get:(url,fn)=>{handlers['GET '+url]=fn},post:(url,...args)=>{handlers[url]=args.at(-1)}}
  const check=(ok,status=400)=>{if(!ok)throw Error(String(status))}
  registerPlanner(app,{check,workshop:()=>workshop,sensitive:value=>value.includes('private-value'),models:()=>[...Object.values(models),'sonnet'],
    text(value,n){check(typeof value==='string'&&value.trim()&&value.length<=n);return value.trim()},
    ask:async options=>{
      options.recheck()
      sent.push(options)
      const reply=replies.shift()
      const raw=typeof reply==='function'?await reply():reply
      if(raw===undefined)throw Error('Provider down')
      return raw
    }})
  const reply={code(){return this},send:value=>value}
  const base='/v1/planner/session'
  const post=async(url,body)=>handlers[url]({body},reply)
  const read=()=>handlers['GET '+base]()
  // Waits until the session stops working by itself.
  const settled=async()=>{for(let i=0;i<200;i++){const v=read();if(!['understanding','planning','repairing','checking','improving'].includes(v.phase))return v;await new Promise(r=>setTimeout(r,2))}throw Error('Still working')}
  return {root,post,read,settled,sent,board,replies,start:(extra={})=>post(base,{...input,models,...extra}),
    act:(name,body={})=>post(base+'/'+name,{ticket:read().ticket,...body}),
    commit:(view,extra={})=>post('/v1/planner/commit',{...view.request,revision:view.plan.revision,tasks:view.plan.tasks,approved:true,session:view.ticket,...extra})}
}

test('one consent takes an idea through questions, a plan and an independent check to the board',async t=>{
  const o=await office(t,[async()=>{await new Promise(r=>setTimeout(r,20));return JSON.stringify({summary:'Bookings for a clinic',questions:[question]})},plan(),approve])
  await assert.rejects(o.start({consent:false}),/403/)
  await assert.rejects(o.start({models:{plan:'opus',review:'instinct'}}),/409/)
  await assert.rejects(o.start({brief:'private-value'}),/400/)
  assert.equal(o.sent.length,0)
  assert.equal((await o.start()).phase,'understanding')
  await assert.rejects(o.start(),/409/)
  let v=await o.settled()
  assert.equal(v.phase,'questions')
  assert.deepEqual(v.questions,[question])
  await assert.rejects(o.act('answer',{answers:[]}),/400/)
  await assert.rejects(o.act('answer',{answers:['private-value']}),/400/)
  await o.act('answer',{answers:['Reception only']})
  v=await o.settled()
  assert.deepEqual([v.phase,v.review,v.used,v.open],['ready','approved',3,[]])
  assert.deepEqual(o.sent.map(x=>x.provider),['opus','opus',models.review])
  assert.ok(o.sent[1].prompt.includes('Reception only')&&o.sent[2].prompt.includes('Booking service'))
  // Code goes to the standard model. The brief names patients, so even the tester stays with Claude.
  assert.deepEqual(v.plan.tasks.map(t=>t.modelId),['sonnet','sonnet','sonnet'])
  assert.equal(v.requests>=6,true)
  assert.equal(o.board().projects.length,0)
  await assert.rejects(o.commit(v,{session:undefined}),/412/)
  await assert.rejects(o.commit(v,{brief:'Something else'}),/412/)
  assert.deepEqual(await o.commit(v),{id:'clinic'})
  const [project]=o.board().projects
  assert.deepEqual(project.decisions,['Technology: Node.js 22 without packages','Who books? Reception only','Not in this version: Monthly reports'])
  assert.equal(o.read().phase,'idle')
})

test('a clear idea skips the questions and findings improve the plan once',async t=>{
  const better=plan([task('backend-developer','Booking service with a double booking rule'),task('frontend-developer','Booking screen',[0]),task('qa-engineer','Test booking',[0,1])])
  const o=await office(t,['```json\n{"summary":"Bookings","questions":[]}\n```',plan(),'{"verdict":"changes","findings":["Task 1 lets two people book one time."]}',better])
  await o.start()
  const v=await o.settled()
  assert.deepEqual([v.review,v.used,v.findings],['improved',4,['Task 1 lets two people book one time.']])
  assert.match(v.plan.tasks[0].title,/double booking/)
  assert.ok(o.sent[3].prompt.includes('two people book one time'))
})

test('the Office finds missing tests and an oversized plan without asking an AI',async t=>{
  const {inspect,requests}=await import('../apps/api/src/plan-rules.mjs')
  const untested={tasks:[task('backend-developer','Service'),task('technical-writer','Guide',[0])]}
  assert.match(inspect(untested,brief,'en').join(),/No tester follows the code in task 1/)
  const large={tasks:[...Array.from({length:11},(_,i)=>task('backend-developer','Part '+i)),task('qa-engineer','Test all',[...Array(11).keys()])]}
  assert.equal(requests(large.tasks,brief),24)
  assert.deepEqual(inspect(large,brief,'en'),[])
  large.tasks[0].acceptance='Only signed-in staff with the right permissions see patients'
  assert.match(inspect(large,brief,'en').join(),/at least 25 requests/)
  assert.match(inspect({tasks:[task('software-architect','Choose the framework')]},brief,'en').join(),/already chosen/)
  // An approval does not hide a problem that the Office can see.
  const o=await office(t,['{"summary":"x","questions":[]}',JSON.stringify({...JSON.parse(plan()),...untested}),approve,plan()])
  await o.start()
  const v=await o.settled()
  assert.deepEqual([v.review,v.open,v.findings],['improved',[],[]])
  assert.match(v.notes.join(),/No tester/)
  assert.match(o.sent[3].prompt,/No tester/)
})

test('an unusable plan is repaired once, and a second one stops with a choice for the owner',async t=>{
  const o=await office(t,['{"summary":"x","questions":[]}',plan([task('backend-developer','A',[3]),task('qa-engineer','B')]),plan(),approve])
  await o.start()
  assert.equal((await o.settled()).review,'approved')
  assert.match(o.sent[2].prompt,/could not be used: Task 1: "after"/)
  await o.act('drop')
  o.replies.push('{"summary":"x","questions":[]}','no','no')
  await o.start()
  let v=await o.settled()
  assert.deepEqual([v.phase,v.failure,v.used,v.again,v.problem],['failed','format',3,true,'It was not JSON.'])
  o.replies.push(plan(),approve)
  await o.act('again')
  v=await o.settled()
  assert.deepEqual([v.phase,v.review,v.used],['ready','approved',5])
})

test('detailed criteria are accepted, and every fault is named at once',async t=>{
  const long={...task('frontend-developer','Site'),acceptance:'x'.repeat(600)}
  const o=await office(t,['{"summary":"x","questions":[]}',plan([{...long,acceptance:'x'.repeat(601)},{...task('nobody','B'),reason:''}]),plan([long,task('qa-engineer','B',[0])]),approve])
  await o.start()
  const v=await o.settled()
  assert.equal(v.phase,'ready')
  for(const part of ['Task 1: acceptance must have 1 to 600 characters, and it has 601.','Task 2: the reason is missing.','Task 2: the owner'])assert.ok(o.sent[2].prompt.includes(part),part)
  await o.commit(v)
  assert.equal(o.board().tasks[0].acceptance.length,600)
})

test('a plan survives a check or an improvement that did not arrive',async t=>{
  const o=await office(t,['{"summary":"x","questions":[]}',plan(),undefined])
  await o.start()
  let v=await o.settled()
  assert.deepEqual([v.phase,v.review,v.failure,v.again],['ready','missing','provider',true])
  o.replies.push('{"verdict":"changes","findings":["Say what happens when a time is taken."]}','broken')
  await o.act('again')
  v=await o.settled()
  assert.deepEqual([v.review,v.open,v.used],['open',['Say what happens when a time is taken.'],5])
  assert.equal(v.plan.tasks.length,3)
})

test('the request limit holds and a dropped session ignores a late reply',async t=>{
  const o=await office(t,[undefined])
  await o.start()
  for(let i=1;i<6;i++){await o.settled();await o.act('again')}
  const v=await o.settled()
  assert.deepEqual([v.used,v.phase,v.again,o.sent.length],[6,'failed',false,6])
  await assert.rejects(o.act('again'),/409/)
  let finish
  o.replies.push(()=>new Promise(done=>{finish=done}))
  await o.act('drop')
  await o.start()
  await o.act('drop')
  finish('{"summary":"late","questions":[]}')
  await new Promise(r=>setTimeout(r,10))
  assert.equal(o.read().phase,'idle')
  assert.equal(o.sent.length,7)
})

test('long or repeated answers from an AI are cut safely and never block the owner',async()=>{
  const {readUnderstanding,readPlan,decisions}=await import('../apps/api/src/plan-rules.mjs')
  const {questions}=readUnderstanding(JSON.stringify({summary:'s'.repeat(900),questions:[{question:'q\n'.repeat(300),why:'',options:['A','A','B'],recommended:2},{question:'One option',options:['A']},question,question]}))
  assert.equal(questions.length,2)
  assert.deepEqual([questions[0].options,questions[0].recommended,questions[0].question.length<=160],[['A','B'],1,true])
  assert.throws(()=>readPlan(plan([task('backend-developer','x'.repeat(221)),task('qa-engineer','B')]),['backend-developer','qa-engineer']),/Task 1: title/)
  assert.throws(()=>readPlan(plan([task('ceo','A'),task('qa-engineer','B')]),['qa-engineer']),/listed roles/)
  const p=JSON.parse(plan())
  p.later=Array(6).fill('l'.repeat(120))
  for(const row of decisions({lang:'ar',answers:[{question:'q'.repeat(160),answer:'a'.repeat(160)}],plan:p}))assert.ok(row.length<=460)
})

test('what is saved can always be run: hidden marks are removed and credentials are refused',async t=>{
  const {clean}=await import('../apps/api/src/artifacts.mjs')
  const o=await office(t,[JSON.stringify({summary:'x',questions:[question]}),plan().replace('without packages','\\u202Bwithout packages'),approve])
  await o.start()
  await o.settled()
  await assert.rejects(o.act('answer',{answers:['Authorization: Basic abc']}),/400/)
  await o.act('answer',{answers:['\u202Bالاستقبال\u202C\nبس']})
  const v=await o.settled()
  assert.equal(v.answers[0].answer,'الاستقبال بس')
  await o.commit(v)
  for(const row of o.board().projects[0].decisions)assert.ok(clean(row,()=>false),row)
  // A plan with a header example is written again instead of stopping the project later.
  o.replies.push('{"summary":"x","questions":[]}',plan([task('backend-developer','Accept Authorization: Bearer abc'),task('qa-engineer','B',[0])]),plan(),approve)
  await o.start({id:'second'})
  assert.equal((await o.settled()).used,4)
  assert.match(o.sent.at(-2).prompt,/looks like a credential/)
})

test('a window with an earlier plan cannot save it next to newer decisions',async t=>{
  const o=await office(t,['{"summary":"x","questions":[]}',plan(),undefined])
  await o.start()
  const first=await o.settled()
  o.replies.push('{"verdict":"changes","findings":["Use .NET."]}',plan().replace('Node.js 22 without packages','.NET 9'))
  await o.act('again')
  const second=await o.settled()
  assert.equal(second.stack.choice,'.NET 9')
  await assert.rejects(o.commit(first),/412/)
  await o.commit(second)
  assert.match(o.board().projects[0].decisions[0],/NET 9/)
})

test('a role suspended during planning keeps the plan readable, and unsaid risks are named',async t=>{
  const o=await office(t,[JSON.stringify({summary:'x',questions:[question]}),plan(),approve])
  await o.start()
  await o.settled()
  await o.act('answer',{answers:['Patients sign in and see their medical records']})
  let v=await o.settled()
  // The finished page comes back for its look. Nothing says that it holds private data.
  assert.deepEqual([v.unsaid,v.owner],[true,[{index:1,kind:'look'}]])
  assert.match(o.sent[2].prompt,/no task does/)
  const {profile,team}=await import(pathToFileURL(join(o.root,'scripts/team.mjs')).href)
  const {allowed,...saved}=profile(team().get('frontend-developer'))
  mkdirSync(join(o.root,'office/memory/private'),{recursive:true})
  writeFileSync(join(o.root,'office/memory/private/profiles.json'),JSON.stringify({'frontend-developer':{...saved,active:false}}))
  assert.equal(team().get('frontend-developer').active,false)
  v=o.read()
  assert.equal(v.plan.tasks[1].owner,'project-manager')
})

test('source material reaches every planning step and stays off the board',async t=>{
  const o=await office(t,['{"summary":"x","questions":[]}',plan(),approve])
  const material='خبرة 4 سنين\r\nLeads "releases" for clinics'
  for(const wrong of ['x'.repeat(20001),'password: hunter2',7])await assert.rejects(o.start({material:wrong}),/400/)
  assert.equal(o.sent.length,0)
  // Only Claude reads it, whatever the consent names.
  await assert.rejects(o.start({material}),/400/)
  assert.equal(o.sent.length,0)
  await o.start({material,models:claude})
  const v=await o.settled()
  assert.equal(v.phase,'ready')
  assert.equal(o.sent.length,3)
  for(const {prompt} of o.sent)assert.ok(prompt.includes('Source material from the owner')&&prompt.includes('خبرة 4 سنين\\nLeads'))
  assert.equal(v.material,material.length-1)
  assert.ok(!JSON.stringify(v).includes('Leads'))
  const file=join(o.root,'projects',input.id,'material/source.md')
  assert.ok(!existsSync(file))
  await o.commit(v)
  assert.equal(readFileSync(file,'utf8'),material.replace('\r',''))
  assert.ok(!JSON.stringify(o.board()).includes('Leads'))
  // Another project that took the name first keeps its own text.
  o.replies.push('{"summary":"x","questions":[]}',plan(),approve)
  await o.start({id:'second',material:'Other text',models:claude})
  const late=await o.settled()
  const {reviseTasks}=await import(pathToFileURL(join(o.root,'scripts/workflow.mjs')).href)
  reviseTasks(data=>data.projects.push({id:'second',brief:'Taken'}))
  await assert.rejects(o.commit(o.read()),/409/)
  assert.ok(late.material&&!existsSync(join(o.root,'projects/second/material')))
})

test('through the real API, decisions reach the employee, can be edited and survive a backup check',async t=>{
  const root=mkdtempSync(path('plan-api-')),env={...process.env}
  let api
  t.after(async()=>{process.env=env;try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}})
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[],tasks:[]}))
  const file=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(file,'')
  Object.assign(process.env,{AI_COMPANY_CLAUDE_PATH:file,AI_COMPANY_ENABLE_CLAUDE:'1'})
  const {initializeWorkspace}=await import(pathToFileURL(join(root,'scripts/workflow.mjs')).href)
  initializeWorkspace()
  const token='a1'.repeat(32),limits=[],used=[]
  const replies=['{"summary":"x","questions":[]}',plan(),approve]
  const {buildApi}=await import(pathToFileURL(join(root,'apps/api/src/server.mjs')).href)
  api=buildApi({token,executeClaude:async(_,args,opts)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    limits.push(opts.timeout);used.push(args[args.indexOf('--model')+1])
    return {type:'result',subtype:'success',is_error:false,result:replies.shift()}
  }})
  const call=(method,url,payload,tag)=>api.inject({method,url:'/v1/'+url,payload,headers:{host:'127.0.0.1:4317',authorization:'Bearer '+token,...(tag?{'if-match':tag}:{})}})
  assert.equal((await call('POST','planner/session',{...input,models:{plan:'opus',review:'instinct'}})).statusCode,409)
  assert.equal((await call('POST','planner/session',{...input,models:{plan:'opus',review:'sonnet'}})).statusCode,202)
  let v
  for(let i=0;i<200;i++){v=(await call('GET','planner/session')).json();if(v.phase==='ready')break;await new Promise(r=>setTimeout(r,5))}
  assert.deepEqual([v.phase,v.review,used],['ready','approved',['opus','opus','sonnet']])
  assert.deepEqual(limits,[180000,180000,180000])
  const tasks=v.plan.tasks.map(x=>({...x,route:'claude-standard',modelId:'sonnet'}))
  assert.equal((await call('POST','planner/commit',{...v.request,revision:v.plan.revision,tasks,approved:true,session:v.ticket})).statusCode,201)
  const options={model:'sonnet',limit:1,reuse:false,drafts:false}
  const seen=async()=>{
    const r=await call('POST','worker/clinic/preview',options)
    assert.equal(r.statusCode,200,r.body)
    return JSON.parse(r.json().queue[0].payload).decisions
  }
  assert.equal((await seen())[0],'Technology: Node.js 22 without packages')
  const edit=async extra=>call('POST','workspace/clinic',{action:'edit',name:'Clinic',brief,repo:'',...extra},(await call('GET','board')).headers.etag)
  assert.equal((await edit({decisions:['Authorization: x']})).statusCode,400)
  assert.equal((await edit({})).statusCode,200)
  assert.equal((await seen()).length,2)
  // The short path belongs to the decisions of the plan. The same ones keep it, and other ones bring every review back.
  const flow=await import(pathToFileURL(join(root,'scripts/workflow.mjs')).href)
  const way=()=>flow.board().projects.find(p=>p.id==='clinic').path
  flow.reviseTasks(data=>{data.projects.find(p=>p.id==='clinic').path='short'},{before(){},after(){}})
  assert.equal((await edit({decisions:await seen()})).statusCode,200)
  assert.equal(way(),'short')
  assert.equal((await edit({decisions:Array(10).fill('قرار')})).statusCode,400)
  // Technology, two lines for the look, a second idea, three answers and two lists.
  assert.equal((await edit({decisions:Array(9).fill('قرار '.repeat(90).trim())})).statusCode,200)
  assert.equal(way(),undefined)
  const backup=(await call('GET','backup')).json()
  assert.equal((await call('POST','backup/verify',backup)).json().projects,1)
  assert.equal((await edit({decisions:[]})).statusCode,200)
  assert.equal(await seen(),undefined)
})

test('quoted credentials are caught, and an approval with a remark is not called a finding',async t=>{
  const quoted=[task('backend-developer','Return {"token": "abc"}'),task('qa-engineer','B',[0])]
  const untested=[task('backend-developer','A'),task('frontend-developer','C',[0])]
  const o=await office(t,['{"summary":"x","questions":[]}',plan(quoted),plan(untested),'{"verdict":"approve","findings":["Name the port."]}',undefined])
  await o.start({brief:'\u202B'+brief+'\u202C'})
  const v=await o.settled()
  assert.match(o.sent[2].prompt,/looks like a credential/)
  assert.equal(v.request.brief,brief)
  assert.deepEqual([v.review,v.verdict,v.findings],['open','approve',['Name the port.']])
  assert.match(v.open.join(),/No tester/)
  assert.ok(!v.open.includes('Name the port.'))
  await o.commit(v)
  assert.equal(o.board().projects[0].brief,brief)
})

test('company rules that stay broken get one more round inside the same limit',async t=>{
  const code=[task('backend-developer','Booking rules'),task('frontend-developer','Booking screen',[0])]
  const partial=[...code,task('qa-engineer','Test the rules',[0])],full=[...code,task('qa-engineer','Test booking',[0,1])]
  const changes='{"verdict":"changes","findings":["Task 1 needs a build script."]}',start=['{"summary":"x","questions":[]}',plan(partial),changes,plan(partial)]
  const o=await office(t,[...start,plan(full)])
  await o.start()
  let v=await o.settled()
  assert.deepEqual([v.used,v.review,v.open,v.plan.tasks[2].after],[5,'improved',[],[0,1]])
  assert.deepEqual(v.findings,['Task 1 needs a build script.'])
  assert.match(o.sent[4].prompt,/Still open.*No tester follows the code in task 2/)
  assert.ok(!o.sent[4].prompt.includes('needs a build script'))
  // It never repeats, and a round that did not arrive keeps the corrected plan.
  for(const last of [plan(partial),undefined,'nonsense']){
    o.replies.length=0
    o.replies.push(...start,last)
    await o.start()
    v=await o.settled()
    assert.deepEqual([v.used,v.review,v.open.length,v.again],[5,'improved',1,false])
  }
  // A result with more problems than before is dropped.
  o.replies.length=0
  o.replies.push(...start,plan([task('software-architect','Pick a stack'),...code.map(x=>({...x,after:[0]}))]))
  await o.start()
  assert.equal((await o.settled()).plan.tasks[2].owner,'qa-engineer')
  // The same single message can cover more tasks than before.
  o.replies.length=0
  o.replies.push(...start,plan([...code,task('mobile-developer','Phone screen',[0]),task('qa-engineer','Test the rules',[0])]))
  await o.start()
  assert.equal((await o.settled()).plan.tasks.length,3)
})

test('the owner sees which word holds a task back',async t=>{
  const {ownerTasks}=await import('../apps/api/src/plan-rules.mjs')
  const rows=[task('backend-developer','Outage rules'),task('frontend-developer','شاشة تسجيل دخول الفريق',[0])]
  assert.deepEqual(ownerTasks(rows,'Outage of the payments service'),[{index:0,kind:'sensitive',word:'payments',from:'idea'},{index:1,kind:'sensitive',word:'تسجيل دخول',from:'task'}])
  assert.deepEqual(ownerTasks(rows.slice(0,1),'Outage of the orders service'),[])
  // Only the word that really holds this role back is named.
  assert.deepEqual(ownerTasks([task('qa-engineer','Test the admin screen')],'Outage of the payments service'),[{index:0,kind:'sensitive',word:'payments',from:'idea'}])
  assert.deepEqual(ownerTasks([task('code-reviewer','Check the admin screen')],'Outage of the orders service'),[])
  // A guide and a report are held by the words of their own subject.
  assert.deepEqual(ownerTasks([task('technical-writer','Guide to sign in'),task('qa-engineer','اختبار كشف المرتبات')],'Outage of the orders service'),
    [{index:0,kind:'sensitive',word:'sign in',from:'task'},{index:1,kind:'sensitive',word:'المرتبات',from:'task'}])
  assert.deepEqual(ownerTasks([{...task('qa-engineer','Test the screen'),acceptance:'Each role sees its salaries'},task('qa-engineer','Test the user roles')],'Outage of the orders service').map(x=>x.word),['salaries','roles'])
  // The idea is read by the general rule, so "patients" there holds nothing and is not named.
  assert.deepEqual(ownerTasks([task('qa-engineer','Test the screen')],'Patients see their payments'),[{index:0,kind:'sensitive',word:'payments',from:'idea'}])
  assert.deepEqual(ownerTasks([task('qa-engineer','Test the screen')],'Patients book a visit'),[])
})

test('the plan names the word that holds the task, not a sentence that only looks like it',async()=>{
  const {cause}=await import('../apps/api/src/plan-rules.mjs')
  const word=(title,acceptance='Works on a phone',owner='frontend-developer')=>cause({...task(owner,title),acceptance},'Outage of the orders service').word
  for(const [title,expected] of [['Guide to signing in','signing in'],['Only administrators can delete a note','administrators'],['دليل تغيير كلمة السر','كلمة السر'],['دليل إنشاء حساب','إنشاء حساب'],['Guide to creating an account','creating an account'],
    ['Every change is logged in the list of user accounts','user accounts'],['الموظف يسجل دخوله','يسجل دخوله']])
    for(const owner of ['frontend-developer','technical-writer','qa-engineer'])assert.equal(word(title,undefined,owner),expected,owner+': '+title)
  // These look protected from close by, and the sentence shows that they are not.
  for(const start of ['The total shows a minus sign in red','The change log in the page','The author of each note'])assert.equal(word(start+'. Beside it are the bank details'),'bank details',start)
  assert.equal(word('تاريخ انتهاء الصلاحية. كشف المرتبات'),'المرتبات')
  assert.equal(word('Page with a warning sign','On a phone it shows the user accounts'),'user accounts')
  // A comma or a full stop ends a phrase.
  assert.equal(word('Each row has a sign. In the footer, the bank details'),'bank details')
})

test('the owner says once that a word only names what the product shows',async t=>{
  const row=(owner,title,maker,after=[])=>({...task(owner,title,after),maker})
  const rows=[row('frontend-developer','On-call page with the last deploy','sonnet'),row('qa-engineer','Test the page and its rollback list','google',[0])]
  const o=await office(t,['{"summary":"x","questions":['+JSON.stringify(question)+']}',plan(rows),approve])
  const idea='A page for on-call engineers that shows the last deploy of every service'
  await o.start({brief:idea})
  let v=await o.settled()
  // There is nothing to decide before a plan exists.
  await assert.rejects(o.act('topics',{on:true}),/409/)
  await o.act('answer',{answers:['It also shows production incidents']})
  const first=v=await o.settled()
  assert.deepEqual(v.topics,{words:['deploy','rollback','production'],on:false})
  assert.deepEqual(v.owner.map(x=>[x.index,x.kind,x.word]),[[0,'sensitive','deploy'],[1,'sensitive','rollback']])
  assert.deepEqual(v.plan.tasks.map(x=>x.route),['claude-standard','claude-standard'])
  await assert.rejects(o.act('topics',{on:'yes'}),/400/)
  await assert.rejects(o.act('topics',{on:true,words:['payments']}),/400/)
  const cost=v.requests
  v=await o.act('topics',{on:true})
  assert.deepEqual([v.topics.on,v.owner,v.unsaid],[true,[{index:0,kind:'look'}],false])
  // The tester may be the second provider now, and a page needs one reviewer less.
  assert.deepEqual(v.plan.tasks.map(x=>x.route),['claude-standard','google-fast'])
  assert.ok(v.requests<cost)
  // Another window that still shows the earlier state cannot save it.
  await assert.rejects(o.commit(first),/412/)
  const off=await o.act('topics',{on:false})
  assert.deepEqual([off.topics.on,off.owner.length,off.requests],[false,2,cost])
  await assert.rejects(o.commit(v),/412/)
  await o.commit(await o.act('topics',{on:true}))
  assert.deepEqual(o.board().tasks.map(x=>[x.topics,x.maker]),[[['deploy','rollback','production'],'sonnet'],[['deploy','rollback','production'],'google']])
  const flow=await import(pathToFileURL(join(o.root,'scripts/workflow.mjs')).href),hooks={before(){},after(){}},check=ok=>assert.ok(ok)
  // The board keeps only plain words here.
  assert.throws(()=>flow.validate({...o.board(),tasks:o.board().tasks.map(x=>({...x,topics:['two words']}))}),/Invalid task topics/)
  // The decision belongs to this text. A new name keeps it and a new idea does not.
  flow.manageProject(input.id,'edit',{brief:idea,name:'Shift page'},hooks,check)
  assert.ok(o.board().tasks.every(x=>x.topics))
  flow.manageProject(input.id,'edit',{brief:idea+' and can deploy it',name:'Shift page'},hooks,check)
  assert.ok(o.board().tasks.every(x=>!x.topics))
})

test('a check that no steady id allows is named in the report, and nobody asks for it',async()=>{
  const {checkRule}=await import('../apps/api/src/acceptance.mjs'),{defectRule,reviewPrompt:report}=await import('../apps/api/src/reviews.mjs')
  const judge=report({owner:'code-reviewer',strict:true},{id:'T002',owner:'qa-engineer',title:'Test',acceptance:'Works',after:['T001']},{defects:[],checks:[]},'report',[],[],true,checkRule)
  assert.equal(judge.match(/the page gives no stable id for it/g)?.length,2)
  assert.match(checkRule,/no id, or one that changes, leave that check out and name the criterion in the report/)
  assert.match(defectRule,/no defect unless it also changes what a person sees or keeps/)
})

test('an invented service name does not take the work from the second provider once the owner has said so',async t=>{
  const row=(owner,title,acceptance,maker,after=[])=>({...task(owner,title,after),acceptance,maker})
  const rows=[row('frontend-developer','Shift page','Adding a problem of checkout-api shows it in the list','sonnet'),row('technical-writer','Guide to the page','Has the summary of checkout-api','google',[0]),
    row('qa-engineer','Test the page','Adds a problem of checkout-api and closes it','google',[0])]
  const o=await office(t,['{"summary":"x","questions":[]}',plan(rows),approve])
  await o.start({brief:'A page for the shift handover'})
  let v=await o.settled()
  assert.deepEqual(v.topics,{words:['checkout-api'],on:false})
  assert.deepEqual(v.plan.tasks.map(x=>x.route),['claude-standard','claude-standard','claude-standard'])
  assert.ok(v.owner.some(x=>x.kind==='sensitive'))
  v=await o.act('topics',{on:true})
  assert.deepEqual(v.plan.tasks.map(x=>x.route),['claude-standard','google-fast','google-fast'])
  assert.deepEqual(v.owner,[{index:0,kind:'look'}])
  await o.commit(v)
  assert.deepEqual(o.board().tasks.map(x=>x.topics),Array(3).fill(['checkout-api']))
})

test('a service that the plan builds is never offered as an example',async t=>{
  const rows=[{...task('backend-developer','Build auth-service'),maker:'sonnet'},{...task('qa-engineer','Test the service',[0]),acceptance:'auth-service answers',maker:'google'}]
  const o=await office(t,['{"summary":"x","questions":[]}',plan(rows),approve])
  await o.start({brief:'A small service'})
  const v=await o.settled()
  assert.deepEqual(v.topics,{words:[],on:false})
  assert.ok(v.owner.some(x=>x.kind==='sensitive'))
  const {planTopics}=await import('../apps/api/src/plan-rules.mjs')
  const words=(title,acceptance,brief='A small product',answer='yes')=>planTopics({plan:{tasks:[{title,acceptance},{title:'Test it',acceptance:'Works'}]},brief,answers:[{answer}]})
  for(const title of ['The program in apps/auth-service','Write auth-service.js','The auth service','AuthService in Node','Build the auth services'])assert.deepEqual(words(title,'auth-service answers'),[],title)
  for(const [acceptance,brief] of [['billing-service charges each order','Build a billing-service that charges customers'],['We implement the new billing-service'],['billing-service بيرد','عايز تنفيذ خدمة billing-service للعملاء'],['بناء الـbilling-service'],
    ['billing-service charges each order','Create a billing-service that charges customers'],['It works','Write a billing-service.'],['ترد','اعمل خدمة billing-service للعملاء'],['ترد','محتاج إنشاء خدمة billing-service'],['billing-service must be built with Node'],['It works','Build a small internal billing-service']])
    assert.deepEqual(words('The backend',acceptance,brief),[],acceptance)
  // Naming one as data in a list or in a problem is the case that the question exists for.
  for(const text of ['Build a page that shows the state of billing-service','Build a page for billing-service','The last build of billing-service failed','Build rows for billing-service','بناء صفحة لـbilling-service','Build the page. billing-service appears first','Create a billing-service problem and close it','اعمل مشكلة في billing-service','Make billing-service red','مشكلة جديدة لـbilling-service تظهر في الأول','A deploy of billing-service failed'])
    assert.ok(words('The page',text).includes('billing-service'),text)
})

test('a small idea takes the short path in two requests, and the owner can refuse it',async t=>{
  const start='{"summary":"x","questions":[]}',rows=[{...task('frontend-developer','Shift page with its README'),maker:'opus'},{...task('qa-engineer','Test the page',[0]),maker:'google'}]
  const o=await office(t,[start,plan(rows)])
  await o.start({brief:'A page for the shift handover'})
  let v=await o.settled()
  assert.deepEqual([v.phase,v.used,v.review,v.path,v.requests],['ready',2,'short',{short:true,why:'',possible:true},3])
  assert.deepEqual(v.plan.tasks.map(x=>x.route),['claude-opus','google-fast'])
  assert.match(o.sent[1].prompt,/Short path: when one developer can make the whole product/)
  await assert.rejects(o.act('path',{full:'yes'}),/400/)
  const first=v
  v=await o.act('path',{full:true})
  assert.deepEqual(v.path,{short:false,why:'owner',possible:true})
  assert.ok(v.requests>5)
  await assert.rejects(o.commit(first),/412/)
  // The plan can still be read by the independent reviewer.
  o.replies.push(approve)
  await o.act('again')
  v=await o.settled()
  assert.deepEqual([v.review,v.used,v.path.why],['approved',3,'owner'])
  await o.commit(await o.act('path',{full:false}))
  assert.equal(o.board().projects.find(p=>p.id===input.id).path,'short')
})

test('only one page and its tester take the short path',async t=>{
  const start='{"summary":"x","questions":[]}',page=task('frontend-developer','Shift page'),test=task('qa-engineer','Test the page',[0])
  const run=async(rows,extra={},options)=>{const o=await office(t,[start,plan(rows),approve],options);await o.start({brief:'A small page',...extra});return {o,v:await o.settled()}}
  for(const [rows,why,extra,options] of [
    [[page,task('technical-writer','Guide',[0]),task('qa-engineer','Test the page',[0])],'parts'],[[task('backend-developer','Service'),test],'parts'],
    [[task('frontend-developer','Page with a login'),test],'guarded'],[[page,task('qa-engineer','Test the page and its salaries',[0])],'guarded'],[[page,test],'guarded',{brief:'A page for salaries and payments'}],[[page,test],'workshop',{},{workshop:false}]
  ]){
    const {o,v}=await run(rows,extra,options)
    assert.deepEqual([v.used,v.review,v.path.short,v.path.why],[3,'approved',false,why],why)
    await assert.rejects(o.act('path',{full:true}),/409/)
    await o.commit(v)
    assert.equal(o.board().projects.find(p=>p.id===input.id).path,undefined)
  }
  // An answer about a password that no task states still gets a reader.
  const asks=JSON.stringify({summary:'x',questions:[question]}),s=await office(t,[asks,plan([page,test]),approve])
  await s.start({brief:'A small page'})
  await s.settled()
  await s.act('answer',{answers:['Each user signs in with a password']})
  const told=await s.settled()
  assert.deepEqual([told.used,told.review,told.path],[3,'approved',{short:false,why:'guarded',possible:false}])
  // A minus sign is no reason for the full path.
  assert.deepEqual((await run([{...page,acceptance:'The total shows a minus sign in red'},test])).v.path,{short:true,why:'',possible:true})
  // A word that may only name a topic waits for the owner's answer, not for another request.
  const {o,v}=await run([{...page,acceptance:'Shows the last deploy of checkout-api'},test])
  assert.deepEqual([v.used,v.review,v.path],[2,'short',{short:false,why:'guarded',possible:true}])
  assert.deepEqual((await o.act('topics',{on:true})).path,{short:true,why:'',possible:true})
})

test('an employee who prefers the shared bot does not get a released task',async t=>{
  const rows=[task('frontend-developer','Page with the last deploy'),task('qa-engineer','Test the page',[0])]
  const o=await office(t,['{"summary":"x","questions":[]}',plan(rows),approve])
  await o.start({brief:'A page for on-call engineers',strategy:'custom'})
  assert.deepEqual((await o.settled()).plan.tasks.map(x=>x.route),['instinct','instinct'])
  assert.deepEqual((await o.act('topics',{on:true})).plan.tasks.map(x=>[x.route,x.modelId]),Array(2).fill(['claude-standard','sonnet']))
})

test('a new round of planning asks about these words again, and a plan without them asks nothing',async t=>{
  const rows=[task('frontend-developer','Page with the last deploy'),task('qa-engineer','Test the page',[0])]
  const o=await office(t,['{"summary":"x","questions":[]}',plan(rows),undefined],{workshop:false})
  await o.start({brief:'A page for on-call engineers'})
  let v=await o.settled()
  assert.deepEqual([v.review,v.topics],['missing',{words:['deploy'],on:false}])
  await o.act('topics',{on:true})
  o.replies.push(approve)
  await o.act('again')
  v=await o.settled()
  assert.deepEqual([v.review,v.topics.on],['approved',false])
  o.replies.push('{"summary":"x","questions":[]}',plan(),approve)
  await o.start()
  v=await o.settled()
  assert.deepEqual(v.topics,{words:[],on:false})
  await assert.rejects(o.act('topics',{on:true}),/409/)
})

test('the planner picks work that the owner likes, and the owner has the last word',async t=>{
  const o=await office(t,[JSON.stringify({summary:'x',questions:[],examples:['e-000000000000','ID']}),plan(),approve])
  const shelf=await import(pathToFileURL(join(o.root,'apps/api/src/examples.mjs')).href)
  const keep=name=>shelf.keepExample({name,note:'Large headline',sensitive:()=>false,pictures:[{name:'1-desktop-1.jpg',page:'index.html',view:'desktop',about:'top',bytes:Buffer.from('ffd8ffd9','hex')}]})
  const first=keep('Portfolio'),second=keep('Shop')
  o.replies[0]=o.replies[0].replace('"ID"',JSON.stringify(first))
  await o.start()
  const v=await o.settled()
  assert.match(o.sent[0].prompt,/ids of up to 2/)
  assert.ok(o.sent[0].prompt.includes('Large headline')&&!o.sent[1].prompt.includes('Large headline'))
  // An id that does not exist is dropped.
  assert.deepEqual([v.chosen,v.examples.map(e=>e.name).sort()],[[first],['Portfolio','Shop']])
  for(const examples of [[first,first],['e-000000000000'],'x'])await assert.rejects(o.commit(v,{examples}),/400/)
  // One that is deleted while the owner reads the plan does not stop the save.
  shelf.dropExample(first)
  await o.commit(v,{examples:[first,second]})
  assert.deepEqual(shelf.chosenExamples('clinic'),[second])
  assert.ok(!JSON.stringify(o.board()).includes(second))
})
