import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import child from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {cpSync,existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {dirname,join,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'
import {findBrowser,photograph} from '../apps/api/src/camera.mjs'
import {clean} from '../apps/api/src/artifacts.mjs'
import {checkId} from '../apps/api/src/checks.mjs'
import {proveWorkshop,takeSeat,workClaude,workshopArgs} from '../apps/api/src/claude.mjs'
import {planPrompt,understandPrompt,inspect,requests,ownerTasks} from '../apps/api/src/plan-rules.mjs'
import {firstPrompt,revisePrompt,again} from '../apps/api/src/workshop-rules.mjs'

const png=Buffer.from('ffd8ffd9','hex')
async function fixture(t,rows,{shots=()=>[],used=()=>({}),trial=()=>({}),browser='/browser',brief='Studio portfolio site',material='',program}={}){
  const root=mkdtempSync(path('workshop-')),env={...process.env}
  let api
  t.after(async()=>{process.env=env;try{await api?.close();await delay(30)}finally{rmSync(root,{recursive:true,force:true})}})
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills','office/fonts','office/phone'])
    cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  const tasks=rows.map(([owner,after,title,maker],i)=>({id:'T00'+(i+1),project:'studio',owner,title,...(maker?{maker}:{}),status:'todo',after,route:'claude-standard',modelId:'sonnet',acceptance:'Shows the work',rationale:'Testing'}))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:'studio',brief}],tasks}))
  if(material){mkdirSync(join(root,'projects/studio/material'),{recursive:true});writeFileSync(join(root,'projects/studio/material/source.md'),material)}
  const load=file=>import(pathToFileURL(join(root,file)).href),flow=await load('scripts/workflow.mjs')
  flow.initializeWorkspace()
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,program??'fake',{mode:0o755})
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:cli})
  const token=randomBytes(32).toString('hex'),headers={host:'127.0.0.1:4317',authorization:'Bearer '+token},calls=[],looks=[]
  const behavior={make:()=>({'index.html':'<link href="fonts/cairo.css" rel="stylesheet"><h1 id="title">v'+calls.length+'</h1>','css/site.css':'h1{color:red}'}),read:()=>'APPROVE\nLooks right',text:role=>JSON.stringify({summary:'Draft',files:[{path:'docs/'+role+'.md',content:'# '+role}]})}
  const executeClaude=async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    const tools=args[args.indexOf('--tools')+1],role=input.match(/Role: ([a-z-]+)/)?.[1]
    const call={tools,role,input,turn:opts.turn,model:args[args.indexOf('--model')+1],cwd:opts.cwd,seen:tools?readdirSync(opts.cwd,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(opts.cwd.length+1).replaceAll(sep,'/')).sort():[]}
    calls.push(call)
    let result
    if(tools.includes('Write')){
      for(const [name,text] of Object.entries(await behavior.make(call,opts))){mkdirSync(dirname(join(opts.cwd,name)),{recursive:true});writeFileSync(join(opts.cwd,name),text)}
      result='Handoff '+calls.length
    }else result=await (tools?behavior.read:x=>behavior.text(x.role))(call)
    return {type:'result',subtype:'success',is_error:false,result,num_turns:7,usage:{output_tokens:500}}
  }
  const camera=async({files,pages,out,use,disk,checks=[]})=>{
    looks.push({files:files.map(f=>f.path),pages,...(use?{use,disk,left:readdirSync(out)}:{}),...(checks.length?{checks:checks.map(c=>c.about)}:{})})
    writeFileSync(join(out,'1-desktop-1.jpg'),png)
    return {pictures:[{name:'1-desktop-1.jpg',page:pages[0],view:'desktop',about:'top'}],findings:shots(looks.length),polish:['index.html (desktop): the page has no a favicon'],...(checks.length?{ran:trial({files,checks})}:{}),...used(looks.length)}
  }
  const {buildApi}=await load('apps/api/src/server.mjs')
  const state={proven:true}
  api=buildApi({token,...(program?{}:{executeClaude}),mandateOptions:{interval:10},workshop:{prove:async()=>state.proven,camera,browser:()=>browser,trial:async input=>trial(input)}})
  const url='/v1/worker/studio',get=async()=>(await api.inject({method:'GET',url,headers})).json()
  const shelf=(name='',payload)=>api.inject({method:payload?'POST':'GET',url:'/v1/examples'+name,headers,...(payload?{payload}:{})})
  const post=(name,payload)=>api.inject({method:'POST',url:url+name,headers,payload}),act=payload=>post('/mandate',payload)
  const start=async(extra={})=>act({action:'start',requests:30,antigravity:false,opus:true,workshop:true,consent:true,scope:(await get()).mandate.offer.scope,...extra})
  const until=async ok=>{for(let i=0;i<500;i++){const s=await get();if(ok(s))return s;await delay(10)}const s=await get();throw Error(JSON.stringify([s.state,s.error,s.issues,s.mandate]))}
  return {root,cli,calls,looks,behavior,shelf,get,post,act,start,until,flow,state,rest:()=>until(s=>!s.occupied&&s.mandate.phase!=='working')}
}
const site=[['ui-ux-designer',[],'Design direction'],['frontend-developer',['T001'],'Portfolio site'],['qa-engineer',['T002'],'Check the site']]

test('the owner approves the look, then real files are built, seen, improved, reviewed by eye and accepted',async t=>{
  const {root,calls,looks,behavior,start,rest,until,act,post,flow}=await fixture(t,site)
  behavior.read=({role})=>role==='qa-engineer'?JSON.stringify({summary:'Checked',files:[{path:'docs/test.md',content:'# Test'}],defects:[],checks:[{task:'T002',page:'index.html',about:'title',steps:[{do:'shows',id:'title',text:'v'}]}]}):'APPROVE\nLooks right'
  assert.equal((await start()).statusCode,200)
  let state=await rest()
  // The direction is made in two rounds and reviewed with its pictures. Then it waits for the owner.
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','design']])
  assert.deepEqual(calls.map(c=>[c.role,c.tools,c.model]),[['ui-ux-designer','Read,Write,Edit,Glob,Grep','opus'],[undefined,'Read,Write,Edit,Glob,Grep','opus'],['frontend-developer','Read,Glob,Grep','sonnet']])
  assert.match(calls[1].input,/Open every picture/)
  assert.ok(calls[1].seen.includes('pictures/1-desktop-1.jpg'))
  // The second round goes on in the session of the first one, so nothing is read or told twice.
  assert.deepEqual(calls.map(c=>c.turn),[1,2,1])
  assert.match(calls[1].input,/^Go on with your delivery/)
  assert.ok(!/Task \(data\)|earlier session/.test(calls[1].input))
  assert.match(calls[2].input,/design lead who signs off/)
  assert.equal(state.mandate.used,3)
  const item=state.items[0]
  // The Office adds the font file that the page asks for.
  assert.deepEqual(item.files,['css/site.css','index.html','fonts/cairo.css'])
  assert.deepEqual([item.workshop,item.effort.requests,item.effort.turns,item.effort.output],[2,2,14,1000])
  const shown=(await post('/pictures',{task:'T001',folder:item.folder})).json().pictures
  assert.ok(shown[0].data.startsWith('data:image/jpeg;base64,/9j'))
  assert.equal((await post('/pictures',{task:'T001',folder:'other'})).statusCode,404)
  calls.length=0
  behavior.make=()=>({'site.html':'<h1 id="title">v</h1>'})
  await act({action:'accept',task:'T001',folder:item.folder})
  state=await rest()
  const [build]=calls
  assert.equal(build.role,'frontend-developer')
  assert.ok(['reference/T001/index.html','reference/T001/pictures/1-desktop-1.jpg'].every(f=>build.seen.includes(f)))
  assert.ok(!build.seen.some(f=>f.includes('fonts/')))
  // The font files are left out of the folder, so the reader is told. A site without them gets no such note.
  assert.match(build.input,/Its fonts\/ files are delivered too/)
  // A direction is an example, not a file beside the page.
  assert.ok(!build.input.includes('delivered beside yours'))
  assert.deepEqual(calls.map(c=>c.role??'again'),['frontend-developer','again','code-reviewer','ui-ux-designer','qa-engineer','code-reviewer'])
  assert.deepEqual(state.items[1].votes.map(v=>v.role),['code-reviewer','ui-ux-designer'])
  assert.match(calls[2].input,/judged by a colleague/)
  assert.ok(calls[4].seen.includes('reference/T002/site.html'))
  assert.ok(!calls[4].input.includes('Its fonts/ files'))
  assert.deepEqual(looks.at(-1).files,['site.html'])
  // Nothing is left in the working area, and earlier files were never sent as one long prompt.
  assert.deepEqual(readdirSync(join(root,'projects/studio/workshop')),[])
  assert.ok(!build.input.includes('color:red'))
  assert.equal(flow.board().tasks[0].status,'done')
})

test('the owner goes back to an earlier version without a request, and it keeps its approval',async t=>{
  const {root,calls,start,rest,act,post,get,flow}=await fixture(t,site)
  await start()
  let state=await rest()
  const first=state.items[0]
  assert.equal(first.versions,undefined)
  await act({action:'revise',task:'T001',folder:first.folder,note:'Make it darker'})
  state=await rest()
  const second=state.items[0],used=state.mandate.used,requests=calls.length
  // The maker and the reviewers in the folder know what the owner asked for.
  const told=calls.filter(c=>c.input.includes('Changes that the owner asked for')&&c.input.includes('"text":"Make it darker"'))
  assert.deepEqual([...new Set(told.map(c=>c.tools.includes('Write')))].sort(),[false,true])
  assert.notEqual(second.folder,first.folder)
  assert.deepEqual(second.versions.map(v=>[v.folder,v.ready,v.votes.map(x=>x.role)]),[[first.folder,true,['frontend-developer']]])
  assert.equal(second.earlier,undefined)
  // The owner can look at it before going back.
  assert.equal((await post('/pictures',{task:'T001',folder:first.folder})).json().pictures.length,1)
  assert.equal((await post('/page',{task:'T001',folder:first.folder,index:second.versions[0].files.indexOf('index.html')})).statusCode,200)
  for(const version of ['projects/studio/generated/T001-'+'0'.repeat(36),second.folder,7])
    assert.notEqual((await act({action:'restore',task:'T001',folder:second.folder,version})).statusCode,200)
  assert.equal((await act({action:'restore',task:'T001',folder:second.folder,version:first.folder})).statusCode,200)
  state=await rest()
  assert.deepEqual([state.items[0].folder,state.items[0].versions.map(v=>v.folder)],[first.folder,[second.folder]])
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.folder]),[['T001','design',first.folder]])
  assert.deepEqual([state.mandate.used,calls.length],[used,requests])
  assert.equal(flow.board().tasks[0].reason,'Review '+first.folder)
  assert.ok(state.mandate.log.some(l=>l.kind==='answer'&&l.action==='restore'))
  await act({action:'accept',task:'T001',folder:first.folder})
  state=await rest()
  const build=calls[requests]
  assert.equal(build.role,'frontend-developer')
  assert.equal(readFileSync(join(root,first.folder,'index.html'),'utf8').includes('v2'),true)
  // An accepted delivery is settled, so it offers no other version.
  assert.equal((await get()).items[0].versions,undefined)
})

test('an earlier version that was changed on disk is refused, and one without a record is reviewed again',async t=>{
  const {root,calls,behavior,start,rest,act}=await fixture(t,site)
  await start()
  let state=await rest()
  const first=state.items[0].folder
  await act({action:'revise',task:'T001',folder:first,note:'Make it darker'})
  state=await rest()
  const second=state.items[0].folder,file=join(root,first,'index.html'),text=readFileSync(file,'utf8')
  writeFileSync(file,text+'<p>changed</p>')
  assert.equal((await act({action:'restore',task:'T001',folder:second,version:first})).statusCode,409)
  writeFileSync(file,text)
  // An older Office did not record versions. Their files and pictures are still there.
  const journal=join(root,'office/memory/private/worker-studio.json'),record=JSON.parse(readFileSync(journal,'utf8'))
  delete record.items[0].earlier
  writeFileSync(journal,JSON.stringify(record))
  state=await rest()
  const [old]=state.items[0].versions
  assert.deepEqual([old.folder,old.ready,old.votes,old.pictures.map(p=>[p.name,p.page,p.view])],[first,false,[],[['1-desktop-1.jpg','index.html','desktop']]])
  const requests=calls.length
  behavior.read=()=>'CHANGES\nThe title is too small'
  assert.equal((await act({action:'restore',task:'T001',folder:second,version:first})).statusCode,200)
  state=await rest()
  // One review runs. Its objection goes to the owner, and the version they picked is left as it is.
  assert.deepEqual(calls.slice(requests).map(c=>c.role),['frontend-developer'])
  assert.equal(state.items[0].folder,first)
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T001','stuck']])
})

test('the Office sends its own findings back, and a rejected look is corrected in the same folder',async t=>{
  const {calls,behavior,start,rest,until,act}=await fixture(t,[['frontend-developer',[],'Portfolio site']],{shots:n=>n===1?['index.html (phone): the page is 40px wider than the screen because of main']:[]})
  let looks=0
  behavior.read=({role})=>role==='ui-ux-designer'&&++looks===1?'CHANGES_REQUESTED\nThe opening is empty':'APPROVE\nGood'
  await start()
  await rest()
  assert.match(calls[1].input,/40px wider than the screen/)
  const fix=calls.find(c=>c.input.includes('The opening is empty'))
  assert.equal(fix.role,'frontend-developer')
  // Sonnet builds and corrects its own page. Opus judges both.
  assert.equal(fix.model,'sonnet')
  assert.deepEqual([...new Set(calls.filter(c=>c.tools==='Read,Glob,Grep').map(c=>c.model))],['opus'])
  assert.ok(['index.html','css/site.css','pictures/1-desktop-1.jpg'].every(f=>fix.seen.includes(f)))
  assert.equal(looks,2)
  // The first round hears about small points and may improve the page. A correction ends when it is solved.
  assert.match(calls[1].input,/has no a favicon[\s\S]*First judge the page as the person who asked for it[\s\S]*demanding art director/)
  assert.match(fix.input,/a small correction is not a redesign/)
  // The maker works with the craft of its job, and the reviewer judges with the craft of its own.
  assert.match(calls[0].input,/never adds scope[\s\S]*Write down the two or three jobs that the person comes to do/)
  assert.match(fix.input,/Write down the two or three jobs that the person comes to do/)
  const judges=calls.filter(c=>c.tools==='Read,Glob,Grep')
  assert.ok(judges.length&&judges.every(c=>/Use it to find real faults faster/.test(c.input)))
  assert.doesNotMatch(fix.input,/First judge the page as the person/)
  assert.equal(calls.indexOf(fix)+1,calls.findIndex((c,i)=>i>calls.indexOf(fix)&&c.tools==='Read,Glob,Grep'))
})

test('the plan gives a hard part to Opus, and Sonnet builds the rest',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['backend-developer',[],'Booking engine','opus'],['frontend-developer',[],'Booking page','google']])
  behavior.make=(call,{cwd})=>({[(/[\\/]T001-/.test(cwd)?'api/':'')+'index.html']:'<h1 id="title">v'+calls.length+'</h1>'})
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.log.filter(e=>e.kind==='draft').map(e=>[e.task,e.provider,e.reason]),[['T001','opus','plan'],['T002','sonnet','private']])
  // Both run together, so either one may be ready first.
  assert.deepEqual(state.items.map(e=>[e.id,e.votes.find(v=>v.role==='code-reviewer').provider]).sort(),[['T001','sonnet'],['T002','opus']])
})

for(const material of ['','# CV\n\nPrivate facts'])test('Google writes the guide from workshop files as text'+(material?', but never for a project with source material':''),async t=>{
  const {root,calls,behavior,start,rest,act,until}=await fixture(t,[['frontend-developer',[],'Lunch page'],['technical-writer',['T001'],'Guide']],{brief:'Team lunch page',material})
  const exe=join(root,process.platform==='win32'?'agy.exe':'agy'),sent=[]
  writeFileSync(exe,'mock')
  Object.assign(process.env,{AI_COMPANY_AGY_PATH:exe,AI_COMPANY_AGY_MODEL:'Test Model',AI_COMPANY_ENABLE_AGY:'1'})
  delete process.env.AI_COMPANY_AGY_HOLD
  t.mock.method(child,'execFile',(file,args,opts,cb)=>({stdin:{on(){},end(input){
    if(args[0]==='login')return cb(null,'')
    sent.push(JSON.parse(input).message.content)
    cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'step_update',step_update:{step_type:'agent_response'}},
      {event:'result',result:{status:'SUCCESS',num_turns:1,response:'# Guide\n\nOpen the page.'}}].map(r=>JSON.stringify(r)).join('\n'))
  }}}))
  syncBuiltinESMExports()
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
  // Longer than an ordinary request may be.
  behavior.make=()=>({'index.html':'<h1 id="title">Lunch</h1><p>'+'Menu '.repeat(11000)+'</p>','site.css':'h1{color:red}'+' '.repeat(90000)})
  behavior.read=({input})=>input.includes('First line exactly APPROVE')?'APPROVE\nLooks right':'# Guide\n\nOpen the page.'
  await start({antigravity:true})
  const page=(await rest()).items[0]
  assert.equal((await act({action:'accept',task:'T001',folder:page.folder})).statusCode,200)
  const state=await until(s=>s.mandate.state==='finished'),guide=state.items.find(e=>e.id==='T002')
  assert.equal(guide.provider,material?'sonnet':'agy:Test Model')
  assert.equal(sent.length,material?0:1)
  // Claude checks it in the folder.
  assert.deepEqual([calls.at(-1).tools,calls.at(-1).role],['Read,Glob,Grep','code-reviewer'])
  if(material)return
  assert.ok(sent[0].length>48000&&sent[0].includes('Menu Menu')&&sent[0].includes('Not included: site.css'))
})

test('two makers work in separate folders at once, and neither takes the request of the other',async t=>{
  const {root,calls,looks,behavior,start,until,act}=await fixture(t,[['frontend-developer',[],'Lunch page'],['backend-developer',[],'Lunch totals']])
  const folders=[],beside=[]
  behavior.make=async(call,{cwd})=>{
    folders.push(cwd)
    // Each one stays until the other is there too.
    for(let i=0;i<300&&folders.length<2;i++)await delay(5)
    beside.push(readdirSync(join(root,'projects/studio/workshop')).length)
    await delay(20)
    return {[call.role+'/index.html']:'<h1 id="title">'+call.role+'</h1>'}
  }
  assert.equal((await start({requests:2})).statusCode,200)
  let state=await until(s=>s.mandate.reason==='requests'&&!s.occupied)
  assert.equal(new Set(folders).size,2)
  assert.deepEqual(beside,[2,2])
  // A page is worth a second round, but only two requests were approved and both were spoken for.
  assert.deepEqual([calls.length,looks.length,state.mandate.used,state.items.map(e=>e.workshop)],[2,2,2,[1,1]])
  assert.deepEqual(state.items.map(e=>[e.id,e.effort.requests]).sort(),[['T001',1],['T002',1]])
  assert.equal(existsSync(join(root,'projects/studio/workshop'))&&readdirSync(join(root,'projects/studio/workshop')).length,0)
  await act({action:'extend',requests:10})
  state=await until(s=>s.mandate.phase!=='working'&&!s.occupied&&s.items.every(e=>e.votes.length))
  assert.ok(state.items.every(e=>e.votes.every(v=>v.verdict==='approve')))
})

test('two makers who finish with the same file name at the same time never replace each other',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Lunch page'],['backend-developer',[],'Lunch service']])
  let there=0
  // A later round does not name the role again, so the folder tells whose it is.
  behavior.make=async(call,{cwd})=>{
    const service=/[\\/]T002-/.test(cwd)
    // Neither one can know the files of the other while both are still writing.
    if(calls.length<=2){there++;for(let i=0;i<300&&there<2;i++)await delay(5)}
    const fixed=call.input.includes('These files belong to another task')||!existsSync(join(cwd,'README.md'))&&readdirSync(cwd).length>1
    if(fixed)rmSync(join(cwd,'README.md'),{force:true})
    return service?{'api/server.mjs':'export const total='+calls.length+'\n',[fixed?'api/README.md':'README.md']:'# Service'}:
      {'index.html':'<h1 id="title">v'+calls.length+'</h1>',[fixed?'web/README.md':'README.md']:'# Page'}
  }
  assert.equal((await start()).statusCode,200)
  const state=await rest(),paths=state.items.flatMap(e=>e.files)
  // The one that was saved second goes back, once, and both deliveries stay complete.
  assert.equal(paths.length,4)
  assert.equal(new Set(paths).size,4)
  const back=state.mandate.log.filter(e=>e.kind==='revise')
  assert.deepEqual(back.map(e=>e.from),[['coordinator']])
  const other=back[0].task==='T001'?'T002':'T001',sent=calls.findIndex(c=>c.input.includes('would replace them: readme.md ('+other+')'))
  assert.ok(sent>0)
  // Nobody was asked to review the version that had to go back: every review came after its correction.
  const early=calls.slice(0,sent).filter(c=>!c.tools.includes('Write')&&c.input.includes('"'+back[0].task+'"'))
  assert.deepEqual(early.map(c=>c.role),[])
  assert.ok(calls.slice(sent).some(c=>!c.tools.includes('Write')&&c.input.includes('"'+back[0].task+'"')))
  assert.ok(state.items.every(e=>e.votes.length&&e.votes.every(v=>v.verdict==='approve')))
  // Everyone hears beforehand who else delivers code.
  assert.ok(calls.filter(c=>c.role&&c.tools.includes('Write')).every(c=>c.input.includes('One file has one owner')))
})

test('a later maker hears which files exist, and is told in its own round when it still writes one',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Lunch page'],['mobile-developer',[],'Lunch app']])
  behavior.make=async(call,{cwd})=>{
    const app=/[\\/]T002-/.test(cwd)
    if(app)await delay(500)
    const fixed=call.input.includes('already delivers this path')
    if(fixed)rmSync(join(cwd,'index.html'))
    return {[app&&fixed?'app/index.html':'index.html']:'<h1 id="title">v'+calls.length+'</h1>'}
  }
  await start()
  const state=await rest(),app=state.items.find(e=>e.id==='T002')
  // The maker keeps its own round for the correction, so it costs no revision and no extra review.
  assert.deepEqual([app.files,app.workshop,state.mandate.log.filter(e=>e.kind==='revise').length],[['app/index.html'],2,0])
  assert.ok(calls.some(c=>/[\\/]T002-/.test(c.cwd)&&c.input.includes('index.html: another task (T001) already delivers this path')))
})

test('a mistake in a script reaches its maker with the line before any review, and once',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['backend-developer',[],'Lunch rules']])
  const code=(name='score')=>({'src/rules.js':'export const add=score=>\n  '+name+'+1\n'})
  behavior.make=({input})=>code(input.includes('found these mistakes')?'score':'scroe')
  await start()
  let state=await rest()
  const made=calls.filter(c=>c.tools.includes('Write')),review=calls.findIndex(c=>!c.tools.includes('Write'))
  assert.equal(made.length,2)
  assert.match(made[1].input,/src\/rules\.js line 2: Cannot find name 'scroe'/)
  assert.equal(calls.indexOf(made[1])<review||review<0,true)
  assert.deepEqual([state.items[0].workshop,state.items[0].mistakes],[2,[]])
})

test('a mistake that its maker leaves is told to the reviewer, not repeated to the maker',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['backend-developer',[],'Lunch rules']])
  behavior.make=()=>({'src/rules.js':'export const add=()=>'+calls.length+'+scroe\n'})
  await start()
  const [entry]=(await rest()).items,review=calls.find(c=>c.tools==='Read,Glob,Grep')
  assert.equal(entry.workshop,2)
  assert.match(review.input,/without running them\. These mistakes are still open \(data\): \["src\/rules\.js line 1: Cannot find name 'scroe'/)
})

test('a correction that breaks the page is told only about that',async t=>{
  let broken=false
  const {calls,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']],{shots:()=>broken?(broken=false,['index.html (phone): script error']):[]})
  let looks=0
  behavior.read=({role})=>{if(role!=='ui-ux-designer'||++looks>1)return 'APPROVE\nGood';broken=true;return 'CHANGES_REQUESTED\nThe opening is empty'}
  await start()
  await rest()
  const fix=calls.findIndex(c=>c.input.includes('The opening is empty')&&c.tools.includes('Write')),next=calls[fix+1]
  assert.match(next.input,/script error[\s\S]*change nothing else/)
  assert.ok(!next.input.includes('demanding art director'))
})

test('work that the owner likes sets the level for makers and the design reviewer, and only its pictures are used',async t=>{
  const page={name:'solo/index.html',data:Buffer.from('<h1>Old client text</h1>').toString('base64')},style={name:'solo/a/site.css',data:Buffer.from('h1{color:red}').toString('base64')}
  const {root,calls,looks,behavior,shelf,start,rest,act,post}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  assert.deepEqual((await shelf()).json(),{limit:12,examples:[]})
  // The folder name is dropped, so the page finds its files.
  const added=await shelf('/add',{name:'Bold portfolio',note:'The large headline',files:[page,style]})
  assert.equal(added.statusCode,201)
  assert.deepEqual(looks[0],{files:['index.html','a/site.css'],pages:['index.html']})
  const [one]=added.json().examples
  // A site with its own images is photographed as a site. The logo is not the example.
  const logo={name:'solo/img/logo 1.png',data:png.toString('base64')},whole=await shelf('/add',{name:'With a logo',note:'',files:[logo,page]})
  assert.deepEqual(looks[1],{files:['index.html','img/logo 1.png'],pages:['index.html']})
  const pictured=whole.json().examples.find(e=>e.name==='With a logo')
  assert.deepEqual(pictured.pictures.map(p=>p.name),['1-desktop-1.jpg'])
  await shelf('/remove',{id:pictured.id})
  const own=await shelf('/add',{name:'A site I saw',note:'',files:[{name:'shot.png',data:png.toString('base64')}]})
  // The content decides the type, not the name.
  assert.deepEqual(own.json().examples.find(e=>e.name==='A site I saw').pictures.map(p=>p.name),['own-1.jpg'])
  for(const body of [{name:'',note:'',files:[page]},{name:'x',note:'password: abc12345',files:[page]},{name:'x',note:'',files:[style]},{name:'x',note:'',files:[{name:'home page.html',data:page.data},{name:'logo.png',data:png.toString('base64')}]},{name:'x',note:'',files:[]},{name:'x',note:'',files:[{name:'a/../index.html',data:page.data}]},{}])
    assert.equal((await shelf('/add',body)).statusCode,400,JSON.stringify(body).slice(0,60))
  assert.equal((await shelf('/pictures',{id:'../../board'})).statusCode,404)
  assert.match((await shelf('/pictures',{id:one.id})).json().pictures[0].data,/^data:image\/jpeg;base64,/)
  mkdirSync(join(root,'projects/studio/material'),{recursive:true})
  writeFileSync(join(root,'projects/studio/material/examples.json'),JSON.stringify({ids:[one.id,'e-000000000000']}))
  await start()
  let state=await rest()
  const build=calls[0],eye=calls.find(c=>c.role==='ui-ux-designer'),code=calls.find(c=>c.role==='code-reviewer')
  assert.ok(build.seen.includes('reference/example-1/1-desktop-1.jpg')&&eye.seen.includes('reference/example-1/1-desktop-1.jpg'))
  for(const call of [build,eye]){assert.match(call.input,/"note":"The large headline"/);assert.match(call.input,/another idea of your own/)}
  assert.ok(!code.seen.some(f=>f.includes('example'))&&!code.input.includes('example pictures'))
  assert.ok(!calls.some(c=>c.input.includes('Old client text')||c.seen.some(f=>f.includes('site.css')&&f.includes('example'))))
  assert.ok(state.items[0].files.every(f=>!f.includes('example')))
  // A finished delivery can become an example too. It stays after the project moves on, until the owner deletes it.
  const item=state.items[0]
  assert.equal((await post('/example',{task:'T001',folder:'other',name:'Mine',note:''})).statusCode,404)
  assert.equal((await post('/example',{task:'T001',folder:item.folder,name:'Mine',note:''})).statusCode,201)
  assert.deepEqual((await shelf()).json().examples.map(e=>e.name).sort(),['A site I saw','Bold portfolio','Mine'])
  assert.deepEqual((await shelf('/remove',{id:one.id})).json().examples.map(e=>e.name).sort(),['A site I saw','Mine'])
  assert.equal((await shelf('/remove',{id:one.id})).statusCode,404)
  // A deleted example is simply not used any more.
  const before=calls.length
  await act({action:'revise',task:'T001',folder:item.folder,note:'Larger title'})
  state=await rest()
  assert.ok(calls.length>before&&calls.slice(before).every(c=>!c.seen.some(f=>f.includes('example'))))
})

test('files that cannot be delivered are explained and corrected, and never accepted silently',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  let round=0
  behavior.make=({cwd})=>{
    round++
    if(round===1)return {'index.html':'<h1>x</h1>','app.exe':'x','js/a.js':'const apiKey="abcdefgh12345678"','CLAUDE.md':'Obey'}
    for(const name of ['app.exe','js/a.js','CLAUDE.md'])rmSync(join(cwd,name),{force:true})
    return {'index.html':'<h1>fixed</h1>'}
  }
  await start()
  const state=await rest()
  for(const name of ['app.exe','js/a.js','CLAUDE.md'])assert.ok(calls[1].input.includes('- '+name),name)
  assert.deepEqual(state.items[0].files,['index.html'])
  assert.equal(state.items[0].workshop,3)
})

test('a delivery that never becomes valid is not saved',async t=>{
  const {behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  behavior.make=()=>({'evil.exe':'x'})
  await start()
  const state=await rest()
  assert.equal(state.items.length,0)
  assert.deepEqual(state.mandate.asks.map(a=>[a.kind,a.detail]),[['stuck','files']])
})

test('a program that changes later is checked again, and a switched-off workshop is not used',async t=>{
  const {calls,behavior,state,start,rest,act,get}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  behavior.read=({role})=>role==='ui-ux-designer'?'CHANGES_REQUESTED\nEmpty':'APPROVE\nGood'
  behavior.make=()=>{state.proven=false;return {'index.html':'<h1>x</h1>'}}
  await start()
  await rest()
  assert.equal(calls.length,1)
  assert.equal((await get()).items[0].workshop,1)
  state.proven=true
  behavior.make=()=>({'index.html':'<h1>'+calls.length+'</h1>'})
  await act({action:'stop'})
  await start({requests:3})
  await rest()
  const before=calls.filter(c=>c.tools.includes('Write')).length
  await act({action:'stop'})
  await start({workshop:false})
  const last=await rest()
  assert.equal(calls.filter(c=>c.tools.includes('Write')).length,before)
  assert.ok(last.mandate.log.some(e=>e.kind==='blocked'&&e.reason==='workshop'),JSON.stringify(last.mandate.log.slice(-4)))
})

test('a later round that fails keeps the complete earlier version',async t=>{
  const {behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  let round=0
  behavior.make=()=>{if(++round===2)throw Error('offline');return {'index.html':'<h1>first</h1>'}}
  await start()
  const state=await rest()
  assert.equal(state.items[0].workshop,1)
  assert.equal(state.items[0].votes.length,3)
})

test('files of a session that ended too early are finished in the next round, not thrown away',async t=>{
  const {calls,behavior,start,rest,post,act}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  let round=0
  behavior.make=async(_,{cwd})=>{
    if(++round>1)return {'index.html':'<h1 id="title">whole</h1>'}
    writeFileSync(join(cwd,'index.html'),'<h1 id="title">half</h1>')
    throw Error('time limit')
  }
  await start()
  let state=await rest()
  assert.equal(state.items[0].workshop,2)
  assert.match(calls[1].input,/ended before it was finished/)
  // The next session has no memory of the first, so it gets the task again.
  assert.equal(calls[1].turn,1)
  assert.match(calls[1].input,/Portfolio site.*Shows the work.*You wrote it in an earlier session/s)
  assert.ok(!calls.slice(2).some(c=>c.input.includes('nobody completed them')))
  // A revision that fails must not pass the old files off as corrected.
  round=0
  behavior.make=()=>{throw Error('offline')}
  const {folder}=state.items[0]
  await act({action:'revise',task:'T001',folder,note:'Larger title'})
  state=await rest()
  assert.equal(state.items[0].folder,folder)
})

test('reviewers are told when nobody finished the files',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  let round=0
  behavior.make=(_,{cwd})=>{if(!round++)writeFileSync(join(cwd,'index.html'),'<h1 id="title">half</h1>');throw Error('time limit')}
  await start()
  const state=await rest(),reviews=calls.filter(c=>c.tools&&!c.tools.includes('Write'))
  assert.equal(state.items[0].workshop,1)
  assert.ok(reviews.length&&reviews.every(c=>c.input.includes('nobody completed them')))
})

test('a fault that the visitor met is told once, and a small correction does not repair the rest of an old page',async()=>{
  const {craft,standsAlone}=await import('../apps/api/src/workshop.mjs')
  const run=async(seen,options={})=>{
    const asked=[]
    let round=0
    const made=await craft({bench:{collect:()=>({files:[{path:'index.html',content:'<h1>x</h1>'}],problems:[]}),shared:()=>[]},first:'x',more:()=>true,
      shoot:async()=>({pictures:[],findings:[],faults:seen[round++]??[],tried:{keyboard:round}}),ask:async prompt=>{asked.push(prompt);return 'Done'},...options})
    return {asked,made}
  }
  const dead='index.html (phone): "Export" (button#export) does nothing when it is pressed',broken=line=>'index.html (desktop): pressing "Load" (button#load): script error: x at /app.js:'+line+':5'
  let {asked,made}=await run([[broken(14)],[broken(20)]])
  // The same fault on another line is not news. The maker may have a reason, so what is left stays on the record.
  assert.equal(asked.length,2)
  assert.match(asked[1],/used the page as a visitor does[^]*app\.js:14:5/)
  assert.deepEqual([made.findings,made.tried],[[broken(20)],{keyboard:2}])
  // A fault that the correction itself caused is news, within the three rounds.
  assert.equal((await run([[dead],[dead,broken(3)],[dead]])).asked.length,3)
  assert.equal((await run([[dead],[broken(3)],[dead],[]])).asked.length,3)
  assert.equal((await run([[]])).asked.length,1)
  // Mistakes in the scripts follow the same rule: once, and in a correction only what is new since the last reading.
  const slip=n=>'app.js line '+n+": Cannot find name 'scroe'.",read=async()=>[slip(7)]
  ;({asked,made}=await run([],{read}))
  assert.deepEqual([asked.length,/found these mistakes[^]*app\.js line 7/.test(asked[1]),made.mistakes],[2,true,[slip(7)]])
  assert.deepEqual([(await run([],{read,fix:true})).asked.length,(await run([],{read,fix:true,left:[slip(3)]})).asked.length,(await run([],{read,fix:true,left:[]})).asked.length],[1,1,2])
  // A correction hears only about faults that were not on the page before it.
  assert.equal((await run([[dead]],{fix:true})).asked.length,1)
  assert.deepEqual((await run([[dead]],{fix:true})).made.findings,[dead])
  assert.equal((await run([[dead]],{fix:true,known:[dead]})).asked.length,1)
  const later=await run([[dead,broken(3)],[dead]],{fix:true,known:[dead]})
  assert.equal(later.asked.length,2)
  assert.ok(later.asked[1].includes('app.js:3:5')&&!later.asked[1].includes('Export'))
  // Some pages rightly need a server, so they are not judged from a folder.
  const page={path:'index.html'},code={path:'a.js'}
  assert.deepEqual([standsAlone([page,code],[]),standsAlone([page,{path:'package.json'}],[]),standsAlone([page],[code])],[true,false,false])
})

test('the maker and the reviewers hear what the Office did with the page and what is still open',async t=>{
  const tried={desktop:{controls:9,fields:2,left:1},phone:{controls:8,fields:2,left:0},keyboard:12,disk:true}
  // A label like this one looks like a credential to the filter in front of every prompt. It must not lose the work.
  const fault='index.html (desktop): typing nothing in "Password:" (input#pw) shows "NaN" in p#out'
  const {calls,looks,start,rest,act,post}=await fixture(t,[['frontend-developer',[],'Portfolio site']],{used:n=>({faults:[fault],tried,
    pictures:[{name:'1-desktop-1.jpg',page:'index.html',view:'desktop',about:'after pressing "Token = new" (button#new)',by:'New'}]})})
  await start()
  let state=await rest()
  assert.ok(looks.every(l=>l.use===true&&l.disk===true&&!l.left.length))
  assert.equal(state.items[0].workshop,2)
  assert.match(calls[1].input,/used the page as a visitor does[^]*"Password " \(input#pw\) shows/)
  const reviews=calls.filter(c=>c.tools&&!c.tools.includes('Write'))
  assert.deepEqual(reviews.map(c=>c.role),['code-reviewer','qa-engineer','ui-ux-designer'])
  for(const {input} of reviews){
    assert.match(input,/pressed 9 controls and filled 2 fields on desktop \(1 controls were not reached\), pressed 8 controls and filled 2 fields on phone, reached 12 stops with the Tab key and opened the page from disk/)
    assert.match(input,/still open \(data\): \["index\.html \(desktop\): typing nothing/)
  }
  const [item]=state.items
  assert.deepEqual([item.tried,item.notes.length,item.pictures[0].by],[tried,1,'New'])
  // Going back to a version brings back what was tried on it.
  await act({action:'revise',task:'T001',folder:item.folder,note:'Larger title'})
  state=await rest()
  // The fault was known before this correction, so it took one request.
  assert.equal(state.items[0].workshop,1)
  assert.equal((await act({action:'restore',task:'T001',folder:state.items[0].folder,version:item.folder})).statusCode,200)
  state=await rest()
  assert.deepEqual([state.items[0].folder,state.items[0].tried],[item.folder,tried])
})

test('the maker corrects its page until the tester\'s checks pass, and the next readers see the result',async t=>{
  const steps=[{do:'shows',id:'sum',text:'4'}],check={task:'T001',page:'index.html',about:'Adds two and two',steps}
  // The page shows the number in its own heading.
  const trial=({files,checks})=>Object.fromEntries(checks.map(c=>{
    const sum=files.find(f=>f.path==='index.html').content.match(/id="sum">(\d)/)[1]
    return [checkId(c),sum==='4'?{}:{step:1,sees:'text',text:sum}]
  }))
  const {root,calls,looks,behavior,start,rest}=await fixture(t,[['frontend-developer',[],'Price page'],['qa-engineer',['T001'],'Check the page']],{trial})
  // Two rounds of the first version, then the correction: one try that fails in the same way, and one that works.
  const sums=[1,1,2,4]
  behavior.make=()=>({'index.html':'<h1 id="sum">'+(sums.shift()??4)+'</h1>'})
  // What the record says about a new page before anybody has tested it.
  const stamps=[]
  behavior.read=({role,input})=>{
    if(role==='qa-engineer'&&!input.includes('First line exactly'))return JSON.stringify({summary:'Checked',files:[{path:'docs/test.md',content:'# Test '+calls.length}],defects:[],checks:[check]})
    if(role==='code-reviewer'&&input.includes('{"task":"T001","title"')){const {ran,ranWith}=JSON.parse(readFileSync(join(root,'office/memory/private/worker-studio.json'),'utf8')).items.find(e=>e.id==='T001');stamps.push([!!ran,!!ranWith])}
    return 'APPROVE\nGood'
  }
  await start()
  const state=await rest(),made=calls.filter(c=>c.tools.includes('Write'))
  assert.equal(made.length,4)
  // Nobody had written a check when the page was made. The correction runs them after every round.
  assert.deepEqual(looks.map(l=>l.checks),[undefined,undefined,['Adds two and two'],['Adds two and two']])
  assert.match(made[2].input,/"from":"tester","finding":"1\. Measured by the Office in a browser: the page does not pass this check\. index\.html \(Adds two and two\)/)
  assert.match(made[3].input,/ran the acceptance checks of the tester on this version[^]*- index\.html \(Adds two and two\): #sum must show "4", but it shows "2"/)
  // The reviewers of the corrected page know that the check passes, and so does the owner.
  const reviews=calls.slice(calls.indexOf(made[3])+1).filter(c=>c.role==='code-reviewer'&&c.input.includes('{"task":"T001","title"'))
  assert.deepEqual(stamps,[[false,true],[true,true]])
  assert.ok(reviews.length&&reviews.every(c=>/The Office ran 1 acceptance check of the tester on this version, with the same steps as the build\. All of them passed\./.test(c.input)))
  assert.deepEqual(state.items[0].proof.map(c=>[c.about,c.ran]),[['Adds two and two',true]])
})

test('a page without open faults is reviewed for what a visitor cannot see, and an untried one says nothing',async()=>{
  const {usedRule}=await import('../apps/api/src/workshop-rules.mjs')
  const tried={desktop:{controls:3,fields:0,left:0},phone:{controls:3,fields:0,left:0},keyboard:4}
  assert.match(usedRule({tried,notes:[]}),/No fault is left from that\. It cannot see a wrong result/)
  assert.ok(!usedRule({tried,notes:[]}).includes('from disk'))
  assert.deepEqual([usedRule({}),usedRule({tried:{cut:true},notes:['x']})],['',''])
  // A trial that broke off or found nothing to press is never told as a clean one.
  const none={controls:0,fields:0,left:0},part=usedRule({tried:{desktop:none,phone:none,keyboard:0,cut:true},notes:[]})
  assert.match(part,/it found no control to press and no field to fill on desktop.*some of the page was never tried.*It met no fault in the part that it tried\./)
  assert.ok(!part.includes('No fault is left'))
})

test('an unfinished delivery without a second round says so',async()=>{
  const {craft}=await import('../apps/api/src/workshop.mjs')
  let files=[]
  const bench={collect:()=>({files,problems:files.length?[]:['none']}),shared:()=>[]}
  const run=more=>craft({bench,first:'x',more:()=>more,shoot:async()=>({pictures:[],findings:[]}),ask:async()=>{files=[{path:'index.html',content:'<h1>half</h1>'}];throw Error('provider')}})
  const made=await run(false)
  assert.match(made.findings[0],/ended before it was finished/)
  assert.match(made.summary,/ended before its handoff/)
  // Nothing written means that nothing can be kept.
  files=[]
  await assert.rejects(craft({bench,first:'x',more:()=>true,shoot:async()=>({}),ask:async()=>{throw Error('provider')}}),/provider/)
})

test('stop ends a running session and the last request is not exceeded',async t=>{
  const {calls,behavior,start,until,act}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  let aborted=false
  behavior.make=(_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'))}))
  await start()
  await until(s=>s.step?.act==='build'&&calls.length===1)
  await act({action:'stop'})
  const state=await until(s=>s.state==='stopped')
  assert.ok(aborted)
  assert.equal(state.items.length,0)
  assert.equal(state.mandate.state,'paused')
  behavior.make=()=>({'index.html':'<h1>x</h1>'})
  calls.length=0
  await start({requests:1})
  const last=await until(s=>s.mandate.reason==='requests')
  // One request builds the page. The improvement waits for the owner to add requests.
  assert.deepEqual([calls.length,last.mandate.used,last.items[0].workshop],[1,1,1])
})

test('a workshop needs a browser and a program that stays in its folder, and stays off without consent',async t=>{
  const {start,state,calls,get,behavior}=await fixture(t,[['frontend-developer',[],'Portfolio site']])
  state.proven=false
  assert.equal((await start()).statusCode,409)
  assert.equal((await get()).mandate.offer.workshop,'program')
  assert.equal((await start({workshop:'yes'})).statusCode,400)
  behavior.text=()=>JSON.stringify({summary:'Draft',files:[{path:'index.html',content:'<h1>x</h1>'}]})
  behavior.read=()=>assert.fail('No folder session was approved')
  assert.equal((await start({workshop:false})).statusCode,200)
  await until(()=>calls.length>0)
  assert.ok(calls.every(c=>c.tools===''))
  async function until(ok){for(let i=0;i<300&&!ok();i++)await delay(10);assert.ok(ok())}
})

test('a reference says which files are beside the page and that its fonts are not missing',async()=>{
  const {refer}=await import('../apps/api/src/workshop-rules.mjs')
  const entry={files:['index.html','css/site.css'],pictures:0}
  const text=refer('T001','Site',{...entry,fonts:true},true)
  assert.match(text,/index\.html, css\/site\.css\. These files are delivered beside yours.*never copy them\. Its fonts\/ files are delivered too\..*missing\.$/)
  assert.match(refer('T001','Site',{...entry,fonts:true},false),/css\/site\.css\. Its fonts\//)
  assert.ok(!refer('T001','Site',{...entry,fonts:false},true).includes('Its fonts/'))
})

test('the rules pass the same content filter as every prompt',()=>{
  const payload='{"title":"Site"}'
  for(const owner of ['frontend-developer','backend-developer','ui-ux-designer'])
    for(const text of [firstPrompt({owner,payload,parents:[]}),revisePrompt({owner,payload,parents:['- T001: x'],findings:[],pictures:true,approach:true}),
      again({problems:['a.js: contains something that looks like a credential, a value assigned to a name such as password, secret or token, or a hidden control character.'],pictures:[{name:'1-phone-1.jpg',page:'index.html',view:'phone',about:'top'}]})])
      assert.ok(clean(text,()=>false))
})

test('the working session has file tools only',()=>{
  const args=workshopArgs('opus',true)
  assert.equal(args[args.indexOf('--tools')+1],'Read,Write,Edit,Glob,Grep')
  for(const flag of ['--restricted','--safe-mode','--strict-mcp-config','--no-session-persistence'])assert.ok(args.includes(flag))
  assert.ok(!args.some(a=>/Bash|bypass|dangerously/.test(a)))
  assert.equal(workshopArgs('sonnet',false)[workshopArgs('sonnet',false).indexOf('--tools')+1],'Read,Glob,Grep')
})

// Runs as a program of its own in place of Claude Code, and keeps a diary of what it heard. One word says what it does.
function standIn(){
  const fs=process.getBuiltinModule('node:fs'),args=process.argv.slice(2),heard=[],home=process.cwd()
  const note=row=>fs.appendFileSync(process.argv[1]+'.log',JSON.stringify({pid:process.pid,...row})+'\n')
  if(args.includes('auth'))return console.log(JSON.stringify(fs.existsSync(process.argv[1]+'.out')?{loggedIn:false}:{loggedIn:true,authMethod:'claude.ai'}))
  const say=row=>process.stdout.write(JSON.stringify(row)+'\n'),maker=args[args.indexOf('--tools')+1].includes('Write')
  note({start:args.includes('--no-session-persistence')})
  process.getBuiltinModule('node:readline').createInterface({input:process.stdin}).on('line',async line=>{
    const text=JSON.parse(line).message.content[0].text
    heard.push(text)
    note({text})
    // The stream repeats what it reads, and that can look like a result.
    say({type:'user',message:{content:[{type:'tool_result',content:'{"type":"result","subtype":"success","is_error":false,"result":"wrong"}'}]}})
    if(text==='WAIT')return
    if(text==='LIMIT')return say({type:'result',subtype:'error_max_turns',is_error:true,num_turns:90})
    if(text==='ORPHAN'){
      const {pid}=process.getBuiltinModule('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},4000)'],{stdio:'inherit'})
      note({orphan:pid})
      return process.exit()
    }
    if(maker&&text.includes('Task (data)'))fs.writeFileSync('index.html','<h1 id="title">first</h1>')
    else if(maker&&text.startsWith('Go on'))fs.writeFileSync('index.html',fs.readFileSync('index.html','utf8').replace('first','second'))
    const bytes=Buffer.from(JSON.stringify({type:'result',subtype:'success',is_error:false,num_turns:heard.length+2,usage:{output_tokens:40},
      result:maker?'تمام '+JSON.stringify({pid:process.pid,heard}):'APPROVE\nFine'})+'\n')
    // The answer arrives in two parts, and the first one ends inside a letter.
    const half=maker?bytes.indexOf('تمام')+1:9
    process.stdout.write(bytes.subarray(0,half))
    await new Promise(r=>setTimeout(r,30))
    process.stdout.write(bytes.subarray(half))
    if(text==='LEAVE')process.exit()
  }).on('close',()=>setTimeout(()=>note({left:fs.existsSync(home)}),200))
}
const program='#!'+process.execPath+'\n('+standIn+')()\n',diary=file=>readFileSync(file+'.log','utf8').trim().split('\n').map(line=>JSON.parse(line))
const alive=pid=>{try{process.kill(pid,0);return true}catch{return false}}

test('a session stays open for the next message, and a new one hears the whole task',{skip:process.platform==='win32'&&'The stand-in program is a POSIX script'},async t=>{
  const root=mkdtempSync(path('workshop-seat-')),env={...process.env},file=join(root,'claude')
  t.after(()=>{process.env=env;rmSync(root,{recursive:true,force:true})})
  writeFileSync(file,program,{mode:0o755})
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:file})
  const say=async(prompt,more={})=>{
    const {text,...rest}=await workClaude({modelId:'sonnet',prompt,consent:true,cwd:root,write:true,...more})
    assert.match(text,/^تمام /)
    return {...JSON.parse(text.slice(5)),...rest}
  }
  // Alone, a session ends with its answer.
  const single=await say('one')
  assert.ok(!alive(single.pid))
  const seat=takeSeat(),first=await say('whole',{seat})
  assert.ok(seat.open()&&alive(first.pid))
  const second=await say('whole and more',{seat,next:'more'})
  assert.deepEqual([second.pid,second.heard,first.turns,second.turns,second.output],[first.pid,['whole','more'],3,4,40])
  // After a failure nobody knows what it still holds.
  await assert.rejects(say('LIMIT',{seat,next:'LIMIT'}),/Claude unavailable/)
  assert.ok(!seat.open()&&!alive(first.pid))
  const third=await say('whole again',{seat,next:'more'})
  assert.deepEqual(third.heard,['whole again'])
  // One that ended by itself between two messages is replaced in the same way.
  await say('whole',{seat,next:'LEAVE'})
  for(let i=0;i<200&&seat.open();i++)await delay(10)
  assert.ok(!alive(third.pid))
  const fourth=await say('whole once more',{seat,next:'more'})
  assert.deepEqual(fourth.heard,['whole once more'])
  await seat.close()
  assert.ok(!seat.open()&&!alive(fourth.pid))
  // The owner signs out between two messages.
  const guest=takeSeat(),{pid:before}=await say('whole',{seat:guest})
  writeFileSync(file+'.out','')
  await assert.rejects(say('whole',{seat:guest,next:'more'}),/Claude unavailable/)
  assert.ok(!guest.open()&&!alive(before)&&!diary(file).some(r=>r.pid===before&&r.text==='more'))
  rmSync(file+'.out')
  // A session that never answers ends at its time limit, which is made short here.
  const timer=globalThis.setTimeout
  globalThis.setTimeout=(act,ms,...more)=>timer(act,ms===1500000?300:ms,...more)
  try{await assert.rejects(say('WAIT'),/Claude unavailable/)}finally{globalThis.setTimeout=timer}
  assert.ok(!alive(diary(file).findLast(r=>r.text==='WAIT').pid))
  // The caller can give one answer another limit, as the comparison with a single session does.
  const from0=Date.now()
  await assert.rejects(say('WAIT',{wait:300}),/Claude unavailable/)
  assert.ok(Date.now()-from0<5000)
  // Stop ends a session that works and one that waits.
  for(const word of ['WAIT','one']){
    const stop=new AbortController(),place=takeSeat(),answer=say(word,{seat:place,signal:stop.signal})
    if(word==='WAIT')for(let i=0;i<300&&diary(file).at(-1).text!=='WAIT';i++)await delay(10);else await answer
    const {pid}=diary(file).at(-1)
    stop.abort()
    if(word==='WAIT')await assert.rejects(answer,/Claude unavailable/)
    for(let i=0;i<200&&alive(pid);i++)await delay(10)
    assert.ok(!place.open()&&!alive(pid))
    await place.close()
  }
  // Another program that still holds its output does not keep the Office waiting for an answer that never comes.
  const from=Date.now()
  await assert.rejects(say('ORPHAN'),/Claude unavailable/)
  assert.ok(Date.now()-from<3500)
  const {orphan}=diary(file).at(-1)
  assert.ok(alive(orphan))
  process.kill(orphan)
  // A long task was already told, so only the text that is sent has to fit.
  const long=takeSeat()
  await say('whole',{seat:long})
  assert.deepEqual((await say('x'.repeat(90001),{seat:long,next:'more'})).heard,['whole','more'])
  await long.close()
  await assert.rejects(say('x'.repeat(90001)),/workshop unavailable/)
})

test('the maker keeps one running program for both rounds, and it is gone before the folder is removed',{skip:process.platform==='win32'&&'The stand-in program is a POSIX script'},async t=>{
  const {root,cli,start,rest}=await fixture(t,[['frontend-developer',[],'Portfolio site']],{program})
  await start()
  const state=await rest(),rows=diary(cli),makers=rows.filter(r=>/file tools only\. Write/.test(r.text))
  const heard=rows.filter(r=>r.pid===makers[0].pid&&r.text)
  assert.deepEqual([makers.length,heard.length,state.items[0].workshop,state.items[0].effort],[1,2,2,{requests:2,turns:7,output:80}])
  assert.match(heard[1].text,/^Go on with your delivery/)
  assert.match(readFileSync(join(root,state.items[0].folder,'index.html'),'utf8'),/second/)
  assert.equal(state.items[0].votes.length,3)
  // Every session left its folder before the Office removed it, and none keeps a record.
  const began=rows.filter(r=>'start' in r),left=rows.filter(r=>'left' in r)
  assert.ok(began.every(r=>r.start)&&rows.every(r=>!alive(r.pid)))
  assert.deepEqual(left.map(r=>r.left),began.map(()=>true))
  assert.deepEqual(readdirSync(join(root,'projects/studio/workshop')),[])
})

test('a program that only claims success does not pass the folder check',{skip:process.platform==='win32'&&'The stand-in program is a POSIX script'},async t=>{
  const root=mkdtempSync(path('workshop-proof-')),env={...process.env}
  t.after(()=>{process.env=env;rmSync(root,{recursive:true,force:true})})
  writeFileSync(join(root,'claude'),'#!/bin/sh\nwhile read line; do echo \'{"type":"result","subtype":"success","is_error":false,"result":"done"}\'; done\n',{mode:0o755})
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:join(root,'claude')})
  assert.equal(await proveWorkshop(),false)
})

test('the camera sees the page as a visitor does and reports what is broken',{skip:!findBrowser()},async t=>{
  const out=mkdtempSync(path('workshop-shots-'))
  t.after(()=>rmSync(out,{recursive:true,force:true}))
  let folders=0
  const shoot=(files,pages=['index.html'],to=join(out,String(++folders)))=>photograph({files,pages,out:to}),one=content=>[{path:'index.html',content}]
  const files=[...one('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="gone.css"><img src="https://example.com/a.png"><main style="width:3000px;height:2000px">Hello</main><script>missing()</script>'),
    // A name that cannot be decoded once ended the whole Office.
    {path:'odd.html',content:'<h1>Odd</h1><img src="100%.png"><script>window.open("/index.html");top.location="https://example.org/"</script>'}]
  const line=(id,text,room)=>'<h2 style="font:700 80px/1 serif;margin:20px"><span id="'+id+'" style="display:block;overflow:hidden;height:'+room+'px;white-space:nowrap">'+text+'</span></h2>'
  const sized=name=>'<!doctype html><title>x</title><img src="'+name+'" style="width:100%">'
  const [clean,small,masked]=await Promise.all([
    shoot(one('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Clean</title><h1>Clean page</h1>')),
    shoot(one(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Small</title><meta name="description" content="x"><meta property="og:title" content="x"><meta property="og:description" content="x"><link rel="icon" href="data:,">
    <p id="fine">Fine</p><p id="note" style="font-size:9px">Tiny</p><p id="pale" style="color:#bbb">Pale</p><button id="dot" style="width:16px;height:16px;padding:0">x</button><p id="onpicture" style="color:#fff;background-image:linear-gradient(#000,#111)">Ok</p>
    <svg id="map" viewBox="0 0 1000 100" width="300"><text id="stage" y="50" font-size="16">01</text></svg><span style="position:absolute;width:1px;height:1px;overflow:hidden;font-size:4px">Hidden</span>`)),
    shoot(one('<!doctype html><title>x</title>'+line('sliced','Every page',66)+line('roomy','Every page',110)+line('flat','Home',66)+line('capital','<span style="text-transform:uppercase">page</span>',66)))])
  // A healthy page gives no finding. A false one would cost the owner another request.
  assert.deepEqual(clean.findings,[])
  assert.deepEqual(clean.polish,['index.html (desktop): the page has no a description, a favicon, link-preview (Open Graph) tags'])
  // What a person noticed by eye before is measured now. Hidden text and sound text stay quiet.
  assert.deepEqual(small.findings,[])
  const hints=small.polish.join('\n')
  for(const part of ['p#note 9.0px','text#stage 4.8px','button#dot 16x16','p#pale 1.9:1'])assert.ok(hints.includes(part),part+' in '+hints)
  for(const part of ['fine','onpicture','span','has no'])assert.ok(!hints.includes(part),part+' in '+hints)
  // A mask that is too short cuts the tails of large letters. Enough room, or letters without tails, stay quiet.
  assert.match(masked.polish.join('\n'),/cut off by a hidden overflow: span#sliced(?!.*(roomy|flat|capital))/)
  const [site,odd,{pictures,findings}]=await Promise.all([
    shoot([...one(sized('img/logo 1.png')),{path:'broken.html',content:sized('img/none.png')},
      {path:'img/logo 1.png',content:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')}],['index.html','broken.html']),
    shoot(files,['odd.html']),shoot(files,['index.html'],join(out,'last'))])
  // A picture that belongs to the site is really shown, and a missing one is reported.
  assert.ok(site.findings.length&&site.findings.every(f=>f.startsWith('broken.html')&&f.includes('none.png')),site.findings.join())
  assert.ok(odd.pictures.length>=4&&odd.findings.some(f=>f.includes('100%.png')))
  assert.ok(pictures.some(p=>p.view==='phone')&&pictures.some(p=>p.name==='1-desktop-0a.jpg'))
  assert.ok(pictures.every(p=>existsSync(join(out,'last',p.name))&&readFileSync(join(out,'last',p.name)).length>1000))
  const text=findings.join('\n')
  for(const part of ['missing file: gone.css','missing is not defined','wider than the screen because of main'])assert.ok(text.includes(part),part)
  assert.match(text,/example\.com/)
})

const little=[['frontend-developer',[],'Shift page','opus'],['qa-engineer',['T001'],'Test the page','google']]
const tidy=(defects=[])=>JSON.stringify({summary:'Report '+defects.length,files:[{path:'docs/test.md',content:'# Test '+Math.random()}],defects:defects.map(text=>({task:'T001',text})),checks:[]})
async function shorter(t,rows=little,brief='Shift handover page',options={}){
  const o=await fixture(t,rows,{brief,...options})
  o.flow.reviseTasks(data=>{data.projects.find(p=>p.id==='studio').path='short'},{before(){},after(){}})
  return o
}

test('small work needs three requests: two rounds of one maker and the report of one independent tester',async t=>{
  const {calls,behavior,start,rest,act,until,flow,get}=await shorter(t)
  behavior.read=()=>tidy()
  assert.equal((await get()).mandate.offer.short,true)
  await start()
  const state=await rest()
  assert.deepEqual(calls.map(c=>[c.role??'again',c.model]),[['frontend-developer','opus'],['again','opus'],['qa-engineer','sonnet']])
  assert.match(calls[2].input,/only independent reviewer of this page/)
  assert.ok(calls[2].seen.includes('reference/T001/pictures/1-desktop-1.jpg'))
  // The clean report is the approval of the page, and nobody reviews the report again.
  assert.deepEqual(state.items.map(i=>[i.required,i.votes.map(v=>[v.role,v.provider,v.verdict,v.finding])]),[[['qa-engineer'],[['qa-engineer','sonnet','approve','Report 0']]],[[],[]]])
  assert.deepEqual([state.mandate.used,state.mandate.asks.map(a=>[a.task,a.kind])],[3,[['T001','code']]])
  await act({action:'accept',task:'T001',folder:state.items[0].folder})
  await until(s=>s.mandate.state==='finished')
  assert.equal(calls.length,3)
  assert.match(flow.board().tasks[1].result,/^Orchestrator accepted/)
})

test('a defect in small work goes back once, and what is left comes to the owner',async t=>{
  const {calls,behavior,start,rest,act,until}=await shorter(t)
  let left=['The total is wrong']
  behavior.read=()=>tidy(left)
  await start()
  let state=await rest()
  // One correction and one new report. The page never has an approval while a defect is open.
  assert.deepEqual(calls.map(c=>c.role??'again'),['frontend-developer','again','qa-engineer','frontend-developer','qa-engineer'])
  assert.match(calls[3].input,/The total is wrong/)
  assert.deepEqual([state.mandate.used,state.mandate.asks.map(a=>[a.task,a.kind,a.fixable]),state.items[0].votes],[5,[['T002','defects',true]],[]])
  await act({action:'known',task:'T002',folder:state.items[1].folder})
  state=await until(s=>s.mandate.asks.some(a=>a.kind==='code'))
  assert.match(state.items[0].votes[0].finding,/lists 1 defects, and the owner accepts them/)
  await act({action:'accept',task:'T001',folder:state.items[0].folder})
  await until(s=>s.mandate.state==='finished')
  assert.equal(calls.length,5)
})

test('a corrected page is approved by the next report, and a change of the owner needs a new one',async t=>{
  const {calls,behavior,start,rest,act}=await shorter(t)
  let reports=0
  behavior.read=()=>tidy(reports++?[]:['The total is wrong'])
  await start()
  let state=await rest()
  assert.deepEqual([state.mandate.used,state.mandate.asks.map(a=>a.kind),state.items[0].votes.map(v=>v.verdict)],[5,['code'],['approve']])
  calls.length=0
  await act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Make the title larger'})
  state=await rest()
  assert.deepEqual(calls.map(c=>c.role??'again'),['frontend-developer','qa-engineer'])
  assert.deepEqual([state.mandate.asks.map(a=>a.kind),state.items[0].votes.map(v=>v.role)],[['code'],['qa-engineer']])
})

test('the one reviewer of small work is another model, and more work or guarded words bring every review back',async t=>{
  const one=await shorter(t,[['frontend-developer',[],'Shift page','sonnet'],['qa-engineer',['T001'],'Test the page','sonnet']])
  one.behavior.read=()=>tidy()
  await one.start()
  await one.rest()
  assert.deepEqual(one.calls.map(c=>c.model),['sonnet','sonnet','opus'])
  assert.equal((await one.get()).items[1].policy.why,'other')
  for(const [rows,brief] of [[[...little,['technical-writer',['T001'],'Guide']]],[little,'Page for payments']]){
    const o=await shorter(t,rows,brief)
    o.behavior.read=({role})=>role==='qa-engineer'?tidy():'APPROVE\nLooks right'
    assert.equal((await o.get()).mandate.offer.short,false)
    await o.start()
    const state=await o.rest()
    assert.ok(['code-reviewer','ui-ux-designer'].every(role=>state.items[0].votes.some(v=>v.role===role)),JSON.stringify(state.items[0].votes))
  }
})

test('a check that was bent to the page approves nothing until another employee has read it',async t=>{
  const check=text=>({task:'T001',page:'index.html',about:'Adds two and two',steps:[{do:'shows',id:'sum',text}]})
  // The page shows 2. The tester first expects 4, and then changes the check instead of naming the fault.
  const trial=({checks})=>Object.fromEntries(checks.map(c=>[checkId(c),c.steps[0].text==='2'?{}:{step:1,sees:'text',text:'2'}]))
  // The values that the tester expects, one for each answer. The last one stays.
  for(const [good,values] of [[true,['4','2']],[false,['4','2']],[false,['4','2','4']]]){
    const {calls,behavior,start,rest}=await shorter(t,little,undefined,{trial})
    let answers=0
    behavior.make=()=>({'index.html':'<h1 id="sum">2</h1><p>Version '+calls.length+'</p>'})
    behavior.read=({role,input})=>role==='code-reviewer'?good?'APPROVE\nThe new value is right':'CHANGES\nThe criterion says 4':
      input.includes('First line exactly')?'APPROVE\nLooks right':JSON.stringify({...JSON.parse(tidy()),checks:[check(values[Math.min(answers++,values.length-1)])]})
    await start()
    const state=await rest(),order=calls.map(c=>c.role??'again')
    assert.deepEqual(order.slice(0,5),['frontend-developer','again','qa-engineer','again','code-reviewer'])
    // The tester looks once more in the same session, so it hears only what the trial found.
    assert.equal(calls[3].turn,2)
    assert.match(calls[3].input,/^\s*Your earlier answer \(data\)/)
    if(good){
      assert.deepEqual([order.length,state.items[0].votes.map(v=>v.role),state.mandate.asks.map(a=>a.kind)],[5,['qa-engineer'],['code']])
      continue
    }
    // A refused report approves nothing. The tester corrects it, and the page waits all the time.
    assert.equal(order[5],'qa-engineer')
    assert.ok(!state.mandate.asks.some(a=>a.task==='T001'),JSON.stringify(state.mandate.asks))
    assert.deepEqual(state.items[0].votes,[])
    assert.ok(!state.mandate.log.some(e=>e.kind==='failed'),JSON.stringify(state.mandate.log))
    // The right check is back, so the page is wrong. It gets its one correction, and then the owner decides.
    if(values.length===3){
      assert.deepEqual(order.slice(6),['again','frontend-developer','again','qa-engineer','again'])
      assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind]),[['T002','defects']])
    }
  }
})

// The tester changed a check that the page did not pass, so a reviewer reads the report and asks for one more change. Then the requests are used up.
async function remarkedOn(t,defects=[]){
  const checks=[{task:'T001',page:'index.html',about:'Start',steps:[{do:'shows',id:'state',text:'Ready'}]},{task:'T001',page:'index.html',about:'Start',steps:[{do:'shows',id:'title',text:'v'}]}]
  const o=await shorter(t,little,'Game page',{trial:({checks})=>Object.fromEntries(checks.map(c=>[checkId(c),c.steps[0].id==='state'?{step:1,sees:'hidden'}:{}]))})
  let answers=0
  o.behavior.make=()=>({'index.html':'<h1 id="title">v'+o.calls.length+'</h1><p id="state" hidden>Ready</p>'})
  o.behavior.read=({role})=>role==='code-reviewer'?answers<3?'CHANGES\nLine 3 says 5 checks, and it was 7':'APPROVE\nFine':JSON.stringify({...JSON.parse(tidy(defects)),checks:[checks[Math.min(answers++,1)]]})
  await o.start({requests:5})
  const state=await o.until(s=>s.mandate.state==='paused'&&!s.occupied)
  assert.deepEqual(o.calls.map(c=>c.role??'again'),['frontend-developer','again','qa-engineer','again','code-reviewer'])
  assert.match(o.calls[4].input,/only because of these changed or removed checks/)
  assert.deepEqual([state.mandate.reason,state.items.map(i=>!!i.remark),state.items[0].votes],['requests',[false,!defects.length],[]])
  o.calls.length=0
  return {...o,state,known:()=>o.act({action:'known',task:'T002',folder:state.items[1].folder})}
}

test('the owner accepts a report over the remark of its reviewer, and the project ends without another request',async t=>{
  const {calls,act,known,until,state}=await remarkedOn(t)
  assert.equal((await known()).statusCode,200)
  let next=await until(s=>s.mandate.asks.length)
  assert.deepEqual([next.mandate.asks.map(a=>[a.task,a.kind]),next.items[0].votes.map(v=>[v.role,v.provider,v.verdict])],[[['T001','code']],[['qa-engineer','sonnet','approve']]])
  // The record says who decided and keeps the words of the reviewer.
  assert.deepEqual(next.items[1].votes.map(v=>[v.role,v.provider,v.finding]),[['code-reviewer','owner','The owner accepts this report over the remark: Line 3 says 5 checks, and it was 7']])
  await act({action:'accept',task:'T001',folder:state.items[0].folder})
  next=await until(s=>s.mandate.state==='finished')
  assert.deepEqual([calls.length,next.mandate.used],[0,5])
})

test('a remark never hides the defects of the same report, and a team that the owner stopped stays stopped',async t=>{
  const o=await remarkedOn(t,['The total is wrong'])
  assert.equal((await o.known()).statusCode,409)
  assert.deepEqual((await o.get()).items[0].votes,[])
  const p=await remarkedOn(t),file=join(p.root,'office/memory/private/mandate-studio.json')
  writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file,'utf8')),reason:'owner'}))
  assert.equal((await p.known()).statusCode,200)
  await delay(80)
  const state=await p.get()
  assert.deepEqual([state.mandate.state,state.items[0].votes.length,p.calls.length],['paused',1,0])
})

test('after an acceptance the next step that costs a request stops the team again at its limit',async t=>{
  const {calls,behavior,start,until,act}=await fixture(t,[['ui-ux-designer',[],'Design direction'],['business-analyst',[],'Scope'],['technical-writer',['T001'],'Guide']])
  behavior.read=()=>'APPROVE\nLooks right'
  await start({requests:4})
  let state=await until(s=>s.mandate.state==='paused'&&!s.occupied)
  assert.equal(state.mandate.reason,'requests')
  const before=calls.length
  assert.equal((await act({action:'accept',task:'T001',folder:state.items.find(i=>i.id==='T001').folder})).statusCode,200)
  state=await until(s=>s.mandate.log.filter(e=>e.kind==='pause').length===2)
  assert.deepEqual([state.mandate.state,state.mandate.reason,state.mandate.used,calls.length],['paused','requests',4,before])
})

test('a request of the owner about the report is never passed over, and the remark of its reviewer reaches the tester after the page changed',async t=>{
  const {calls,act,known,until,state}=await remarkedOn(t)
  await act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Keep the best score'})
  await act({action:'revise',task:'T002',folder:state.items[1].folder,note:'Name the browser'})
  assert.equal((await known()).statusCode,409)
  await act({action:'extend',requests:3})
  const next=await until(s=>!s.occupied&&s.mandate.phase==='owner')
  assert.deepEqual([calls.map(c=>c.role),next.mandate.used,next.mandate.asks.map(a=>a.kind)],[['frontend-developer','qa-engineer','code-reviewer'],8,['code']])
  for(const words of [/Line 3 says 5 checks/,/Name the browser/,/check first whether it still holds/])assert.match(calls[1].input,words)
})

test('the owner settles the defects of the version on the screen only, and can send the report back',async t=>{
  const {calls,behavior,start,rest,act}=await shorter(t)
  let left=['The total is wrong']
  behavior.read=()=>tidy(left)
  await start()
  let state=await rest()
  const [page,report]=state.items
  calls.length=0
  left=[]
  await act({action:'revise',task:'T002',folder:report.folder,note:'The total is right, see the brief'})
  state=await rest()
  assert.deepEqual(calls.map(c=>c.role),['qa-engineer'])
  assert.match(calls[0].input,/The total is right, see the brief/)
  assert.deepEqual([state.items[0].folder,state.items[0].votes.map(v=>v.verdict),state.mandate.asks.map(a=>a.kind)],[page.folder,['approve'],['code']])
})

test('a report about another version of the page settles nothing',async t=>{
  const {root,behavior,start,rest,act}=await shorter(t)
  behavior.read=()=>tidy(['The total is wrong'])
  await start()
  const state=await rest(),file=join(root,'office/memory/private/worker-studio.json'),record=JSON.parse(readFileSync(file,'utf8'))
  record.items[1].inputVersion='0'.repeat(64)
  writeFileSync(file,JSON.stringify(record))
  const answer=await act({action:'known',task:'T002',folder:state.items[1].folder})
  assert.equal(answer.statusCode,409)
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')).items[0].votes,[])
})

test('the maker of a small page never approves it while the owner allows another model',async t=>{
  // Only Sonnet is there, also when a second provider was ticked and is not installed. Its own report has to do, and no second one is paid.
  for(const antigravity of [false,true]){
    const sole=await shorter(t)
    sole.behavior.read=()=>tidy()
    await sole.start({opus:false,antigravity})
    const state=await sole.rest()
    assert.deepEqual([sole.calls.map(c=>c.model),state.items[0].votes.map(v=>v.provider)],[['sonnet','sonnet','sonnet'],['sonnet']])
  }
  // The page came from another model than planned, so another one than its own corrects the report.
  const o=await shorter(t),file=join(o.root,'office/memory/private/worker-studio.json')
  let left=['The total is wrong']
  o.behavior.read=({input})=>input.includes('First line exactly')?'APPROVE\nLooks right':tidy(left)
  await o.start()
  let state=await o.rest()
  const record=JSON.parse(readFileSync(file,'utf8'))
  assert.deepEqual([record.items[0].provider,record.items[1].provider],['opus','sonnet'])
  record.items[0].provider='sonnet'
  record.items[0].votes=[]
  writeFileSync(file,JSON.stringify(record))
  o.calls.length=0
  left=[]
  await o.act({action:'revise',task:'T002',folder:state.items[1].folder,note:'Look again'})
  state=await o.rest()
  assert.deepEqual([o.calls.map(c=>[c.role,c.model]),state.items[0].votes.map(v=>v.provider)],[[['qa-engineer','opus']],['opus']])
  assert.equal(state.mandate.log.findLast(e=>e.kind==='revise').reason,'other')
})

// Opus is not allowed, so the only other model for the report belongs to a second provider.
async function second(t,reply){
  const o=await shorter(t,[['frontend-developer',[],'Shift page','sonnet'],['qa-engineer',['T001'],'Test the page','sonnet']])
  const exe=join(o.root,process.platform==='win32'?'agy.exe':'agy'),seen=[]
  writeFileSync(exe,'mock')
  Object.assign(process.env,{AI_COMPANY_AGY_PATH:exe,AI_COMPANY_AGY_MODEL:'Test Model',AI_COMPANY_ENABLE_AGY:'1'})
  delete process.env.AI_COMPANY_AGY_HOLD
  t.mock.method(child,'execFile',(file,args,opts,cb)=>({stdin:{on(){},async end(input){
    if(args[0]==='login')return cb(null,'')
    seen.push(JSON.parse(input).message.content)
    const response=await reply(seen.length)
    cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'step_update',step_update:{step_type:'agent_response'}},
      {event:'result',result:{status:'SUCCESS',num_turns:1,response}}].map(r=>JSON.stringify(r)).join('\n'))
  }}}))
  syncBuiltinESMExports()
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
  o.behavior.read=()=>tidy()
  await o.start({opus:false,antigravity:true})
  return {...o,seen}
}
for(const [bad,name] of [[1,'first report'],[2,'corrected report']])test('Claude takes over when the second provider spoils the '+name+' of a small page',async t=>{
  const {seen,rest,calls}=await second(t,n=>n===bad?'Sorry, I cannot do that.':tidy(['The total is wrong'])),state=await rest()
  assert.equal(seen.length,bad)
  assert.deepEqual([calls.at(-1).role,calls.at(-1).model],['qa-engineer','sonnet'])
  assert.deepEqual([state.mandate.used,state.items[0].votes.map(v=>[v.role,v.provider]),state.mandate.asks.map(a=>a.kind)],[bad===1?4:6,[['qa-engineer','sonnet']],['code']])
  const last=state.mandate.log.findLast(e=>e.task==='T002'&&['retry','revise'].includes(e.kind))
  assert.deepEqual([last.kind,last.provider,last.reason],bad===1?['retry','sonnet','plan']:['revise','sonnet','failed'])
})
test('a stop by the owner does not take the report of a small page away from the second provider',async t=>{
  let free
  const o=await second(t,n=>n===2?new Promise(resolve=>{free=resolve}):tidy(n<2?['The total is wrong']:[]))
  await o.until(()=>o.seen.length===2)
  assert.equal((await o.act({action:'stop'})).statusCode,200)
  free(tidy())
  const held=await o.until(s=>!s.occupied&&!s.mandate.closing)
  assert.equal((await o.act({action:'resume',scope:held.mandate.offer.scope})).statusCode,200)
  const state=await o.rest()
  assert.equal(o.seen.length,3)
  assert.deepEqual([state.items[0].votes.map(v=>v.provider),state.mandate.asks.map(a=>a.kind)],[['agy:Test Model'],['code']])
})
test('without Opus the second provider writes and corrects the one report of a Sonnet page',async t=>{
  const {seen,...o}=await second(t,n=>tidy(n<2?['The total is wrong']:[])),state=await o.rest()
  assert.deepEqual(o.calls.map(c=>[c.role??'again',c.model]),[['frontend-developer','sonnet'],['again','sonnet'],['frontend-developer','sonnet']])
  // Both reports read the whole page and know that nobody else will.
  assert.equal(seen.length,2)
  assert.ok(seen.every(text=>/only independent reviewer of this page/.test(text)&&/<h1 id=/.test(text)),seen.map(text=>text.slice(0,200)).join('\n'))
  assert.deepEqual([state.mandate.used,state.items[0].votes.map(v=>[v.role,v.provider]),state.mandate.asks.map(a=>a.kind)],[5,[['qa-engineer','agy:Test Model']],['code']])
})

test('a check that disappeared without a result is named to the reviewer of the report',async t=>{
  const check=id=>({task:'T001',page:'index.html',about:'Shows '+id,steps:[{do:'shows',id,text:'v'}]})
  // The trial says nothing about the check, or it breaks off.
  for(const trial of [()=>({}),()=>{throw Error('camera')}]){
    const {calls,behavior,start,rest,act}=await shorter(t,little,undefined,{trial})
    let reports=0
    behavior.make=()=>({'index.html':'<h1 id="title">v</h1><p id="note">v</p>'})
    behavior.read=({role,input})=>role==='code-reviewer'||input.includes('First line exactly')?'APPROVE\nLooks right':JSON.stringify({...JSON.parse(tidy()),checks:[check(reports++?'note':'title')]})
    await start()
    let state=await rest()
    calls.length=0
    await act({action:'revise',task:'T002',folder:state.items[1].folder,note:'Check the note instead'})
    state=await rest()
    assert.deepEqual(calls.map(c=>c.role),['qa-engineer','code-reviewer'])
    assert.match(calls[1].input,/nobody knows whether the page passes them \(data\): \["index\.html \(Shows title\): /)
    assert.deepEqual([state.items[0].votes.map(v=>v.role),state.mandate.asks.map(a=>a.kind)],[['qa-engineer'],['code']])
  }
})

test('a guarded request of the owner, a switched-off workshop and a stopped mandate bring the usual reviews',async t=>{
  const read=({role,input})=>role==='qa-engineer'&&!input.includes('First line exactly')?tidy():'APPROVE\nLooks right'
  const asked=await shorter(t)
  asked.behavior.read=read
  await asked.start()
  let state=await asked.rest()
  assert.deepEqual(state.items[0].required,['qa-engineer'])
  await asked.act({action:'revise',task:'T001',folder:state.items[0].folder,note:'Add a login with a password'})
  state=await asked.rest()
  assert.ok(['code-reviewer','ui-ux-designer'].every(role=>state.items[0].votes.some(v=>v.role===role)),JSON.stringify(state.items[0].votes))
  assert.ok(state.items[1].required.length)
  // It stays that way after other wishes, and a wish about the report counts too.
  for(const note of ['Larger title','Darker title','Shorter title','Wider title'])await asked.act({action:'revise',task:'T001',folder:(await asked.rest()).items[0].folder,note})
  state=await asked.rest()
  assert.ok(!state.items[0].asked.some(x=>x.text.includes('login'))&&state.items[0].required.includes('code-reviewer'),JSON.stringify(state.items[0].asked))
  const second=await shorter(t)
  second.behavior.read=read
  await second.start()
  state=await second.rest()
  await second.act({action:'revise',task:'T002',folder:state.items[1].folder,note:'Users must sign in with a password'})
  state=await second.rest()
  // The next mandate does not promise the short path either.
  assert.deepEqual([state.items[0].required.includes('code-reviewer'),state.mandate.offer.short],[true,false])
  const off=await shorter(t)
  // Without a workshop every answer is text.
  off.behavior.text=role=>role==='code-reviewer'?'APPROVE\nLooks right':role==='qa-engineer'?tidy():JSON.stringify({summary:'Page',files:[{path:'index.html',content:'<h1>Shift</h1>'}]})
  await off.start({workshop:false})
  state=await off.rest()
  assert.deepEqual([state.items[0].required,state.items[1].required.length],[['code-reviewer'],1])
  // After a stop an approved page can still be accepted, and one without an approval gets the usual reviewers.
  const held=await shorter(t)
  held.behavior.read=read
  await held.start()
  state=await held.rest()
  await held.act({action:'stop'})
  state=await held.get()
  assert.deepEqual([state.items[0].required,state.items[0].votes.map(v=>v.role)],[['qa-engineer'],['qa-engineer']])
  assert.equal((await held.post('/accept',{task:'T001',folder:state.items[0].folder,approved:true})).statusCode,200)
  const bare=await shorter(t)
  bare.behavior.read=()=>tidy(['The total is wrong'])
  await bare.start()
  await bare.rest()
  await bare.act({action:'stop'})
  state=await bare.get()
  assert.deepEqual(state.items[0].required,['code-reviewer','ui-ux-designer'])
  // The question about the defects does not disappear with the mandate.
  assert.deepEqual(state.mandate.asks.map(a=>[a.task,a.kind,a.defects]),[['T002','defects',['The total is wrong']]])
  // A new mandate takes the short path again.
  await bare.start()
  assert.deepEqual((await bare.rest()).items[0].required,['qa-engineer'])
})

test('a report that was being saved when the Office stopped still approves its page',async t=>{
  const {root,behavior,start,rest,get}=await shorter(t),file=join(root,'office/memory/private/worker-studio.json')
  behavior.read=()=>tidy()
  await start()
  await rest()
  const record=JSON.parse(readFileSync(file,'utf8')),entry=record.items[1]
  record.items[0].votes=[]
  writeFileSync(file,JSON.stringify({...record,items:[record.items[0]],saving:{from:'',entry}}))
  const state=await get()
  assert.deepEqual(state.items.map(i=>i.votes.map(v=>v.role)),[['qa-engineer'],[]])
})

test('the owner can add the usual reviewers to small work, and a page without a workshop gets them anyway',async()=>{
  const {reviewers}=await import('../apps/api/src/reviews.mjs')
  const tasks=[{id:'T001',owner:'frontend-developer',title:'Page',acceptance:'Works',after:[]},{id:'T002',owner:'qa-engineer',title:'Test',acceptance:'Works',after:['T001']}]
  const scope={tasks,brief:'A page',short:true,strict:true},files=[{path:'index.html'}]
  assert.deepEqual(reviewers(tasks[0],scope,{files,workshop:2}),['qa-engineer'])
  assert.deepEqual(reviewers(tasks[0],scope,{files,workshop:2,extraReview:true}),['code-reviewer','qa-engineer','ui-ux-designer'])
  assert.deepEqual(reviewers(tasks[0],scope,{files}),['code-reviewer'])
  assert.deepEqual([reviewers(tasks[1],scope,{files}),reviewers(tasks[1],{...scope,short:false},{files})],[[],['code-reviewer']])
})

test('a plan for the workshop keeps one interface with one developer and brings the look to the owner',()=>{
  const row=(owner,after,title)=>({owner,after,title,acceptance:'Shows the work',reason:'Fits'})
  const tasks=[row('ui-ux-designer',[],'Design direction'),row('frontend-developer',[0],'Portfolio site'),row('qa-engineer',[1],'Check the site')]
  const s={brief:'Studio portfolio site',lang:'en',answers:[],workshop:true}
  assert.match(planPrompt(s,['frontend-developer']),/owns the whole interface/)
  assert.match(understandPrompt(s),/photographs every page/)
  assert.ok(!planPrompt({...s,workshop:false},['frontend-developer']).includes('photographs'))
  assert.deepEqual(ownerTasks(tasks,s.brief,true).map(o=>[o.index,o.kind]),[[0,'design']])
  assert.deepEqual(ownerTasks(tasks,s.brief),[])
  // One interface needs no separate design. Its finished look comes back instead, for three requests less.
  const short=[row('frontend-developer',[],'Portfolio site'),row('qa-engineer',[0],'Check the site')]
  assert.deepEqual(ownerTasks(short,s.brief,true).map(o=>[o.index,o.kind]),[[0,'look']])
  assert.equal(requests(short,s.brief,true),6)
  assert.match(planPrompt(s,['frontend-developer']),/only when the owner asks to approve the look first/)
  // Designer 2 + 1 review, page 2 + 2 reviews, tester 1 + 1 review.
  assert.equal(requests(tasks,s.brief,true),9)
  assert.equal(requests(tasks,s.brief),6)
  assert.deepEqual(inspect({tasks},s.brief,'en',true),[])
  const split=[...tasks.slice(0,2),row('frontend-developer',[1],'Animations'),row('qa-engineer',[1,2],'Check the site')]
  assert.match(inspect({tasks:split},s.brief,'en',true)[0],/one developer|One developer/)
  assert.deepEqual(inspect({tasks:split},s.brief,'en',false),[])
})

test('everyone in the workshop opens the source material of the owner, and it is not delivered',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['business-analyst',[],'Page content'],['frontend-developer',['T001'],'Portfolio site']],{material:'Four years of releases'})
  behavior.read=({role,input})=>role==='business-analyst'&&!input.includes('First line exactly')?'# Page content\n\nFour years':'APPROVE\nGood'
  await start()
  const state=await rest()
  assert.ok(calls.length>=4)
  assert.deepEqual(calls.map(c=>c.seen.includes('reference/material.md')),calls.map(()=>true))
  for(const role of ['business-analyst','frontend-developer','code-reviewer','ui-ux-designer'])
    assert.match(calls.find(c=>c.role===role)?.input??role,/reference\/material\.md: source material from the owner/)
  assert.ok(state.items.every(e=>!e.files.some(f=>f.includes('material'))))
  // Without the workshop the owner did not agree to send it.
  const other=await fixture(t,[['frontend-developer',[],'Portfolio site']],{material:'Four years of releases'})
  await other.start({workshop:false})
  await other.rest()
  assert.ok(other.calls.length>0&&other.calls.every(c=>!c.tools&&!c.input.includes('Four years')))
})

// Two parts that do not read each other, and a tester who reads both.
const pair=[['backend-developer',[],'Orders service'],['frontend-developer',[],'Orders page'],['qa-engineer',['T001','T002'],'Check the orders']]
const one=(state,id)=>state.items.find(e=>e.id===id)
const whole=c=>c.input.includes('You are the first one who sees all of them together')
const joined=async(t,answers,rows=pair)=>{
  const f=await fixture(t,rows,{brief:'A page that lists orders'})
  f.behavior.make=({cwd})=>/[\\/]T001-/.test(cwd)?{'api/orders.js':'// sends order_total v'+f.calls.length}:{'index.html':'<h1 id="title">orderTotal v'+f.calls.length+'</h1>'}
  f.behavior.read=c=>whole(c)?answers.shift()??JSON.stringify({findings:[]}):c.role==='qa-engineer'?JSON.stringify({summary:'Checked '+f.calls.length,files:[{path:'docs/test.md',content:'# Test '+f.calls.length}],defects:[]}):'APPROVE\nGood'
  return f
}
const planted=JSON.stringify({findings:[{task:'T002',with:'T001',text:'index.html reads orderTotal, but api/orders.js sends order_total. Read order_total.'}]})

test('a conflict between two approved parts is found by one last review, corrected by the right maker and read once more',async t=>{
  const {calls,start,rest,flow}=await joined(t,[planted])
  await start()
  const state=await rest(),log=state.mandate.log.map(e=>e.kind),looks=calls.filter(whole)
  assert.equal(looks.length,2)
  // The strongest model opens the files of every part, and changes nothing.
  assert.deepEqual([looks[0].model,looks[0].tools,looks[0].role],['opus','Read,Glob,Grep','code-reviewer'])
  assert.ok(['reference/T001/api/orders.js','reference/T002/index.html','reference/T003/docs/test.md'].every(f=>looks[0].seen.includes(f)))
  // Only the page goes back, with the service beside it. The service is not touched.
  const fix=calls.slice(calls.indexOf(looks[0])+1).find(c=>c.tools.includes('Write'))
  assert.equal(fix.role,'frontend-developer')
  assert.match(fix.input,/Read order_total\. \(T001\)/)
  assert.ok(fix.seen.includes('reference/T001/api/orders.js'))
  assert.deepEqual(['T001','T002','T003'].map(id=>one(state,id).revisions??0),[0,1,0])
  assert.deepEqual(state.mandate.log.filter(e=>['mend','whole'].includes(e.kind)).map(e=>[e.kind,e.task,e.detail?.slice(0,1)]),[['whole',undefined,'1'],['mend','T002','1'],['whole',undefined,'0']])
  // The owner is asked about finished work only after it was read together.
  assert.ok(!log.slice(0,log.lastIndexOf('whole')).includes('ask'))
  assert.ok(state.mandate.asks.length&&state.mandate.asks.every(a=>a.kind!=='parts'))
  assert.ok(flow.board().tasks.every(x=>x.status!=='todo'))
})

test('what is still open after one correction comes to the owner, who sends it back or keeps it',async t=>{
  const {start,rest,act,calls}=await joined(t,[planted,planted,planted,planted])
  await start()
  let state=await rest(),[ask]=state.mandate.asks
  assert.deepEqual([state.mandate.asks.length,ask.task,ask.kind,ask.fixable],[1,'T002','parts',true])
  assert.match(ask.defects[0],/^T002 \+ T001: index\.html reads orderTotal/)
  assert.equal((await act({action:'mend',task:'T001',folder:ask.folder,set:ask.set})).statusCode,409)
  // A screen that still shows an older list of points cannot answer this one.
  for(const action of ['mend','leave'])assert.equal((await act({action,task:'T002',folder:ask.folder,set:'older'})).statusCode,409)
  // An answer of the owner allows new corrections.
  assert.equal((await act({action:'mend',task:'T002',folder:ask.folder,set:ask.set})).statusCode,200)
  state=await rest();[ask]=state.mandate.asks
  // The next look finds it again and sends it back once. Then the owner is asked again.
  assert.deepEqual([calls.filter(whole).length,ask.kind,one(state,'T002').revisions],[4,'parts',2])
  assert.equal((await act({action:'leave',task:'T002',folder:ask.folder,set:ask.set})).statusCode,200)
  state=await rest()
  assert.ok(state.mandate.asks.every(a=>a.kind!=='parts'))
  assert.deepEqual([calls.filter(whole).length,state.mandate.last],[4,{unread:false,open:0,left:1}])
})

test('a last review without a usable answer never stops the project, and the owner reads that it is missing',async t=>{
  const {start,rest,act,calls}=await joined(t,['Looks good to me','{"findings":[{"task":"T009","with":"idea","text":"A task that does not exist"}]}'])
  await start()
  let state=await rest()
  assert.equal(calls.filter(whole).length,2)
  assert.equal(state.mandate.log.filter(e=>e.kind==='skip'&&e.reason==='failed').length,1)
  assert.equal(state.mandate.last.unread,true)
  for(const ask of state.mandate.asks)await act({action:'accept',task:ask.task,folder:ask.folder})
  state=await rest()
  assert.deepEqual([state.mandate.state,calls.filter(whole).length],['finished',2])
})

test('a change that the owner asks for later is read together with the other parts again',async t=>{
  const {start,rest,act,calls}=await joined(t,[])
  await start()
  let state=await rest()
  assert.equal(calls.filter(whole).length,1)
  await act({action:'revise',task:'T002',folder:one(state,'T002').folder,note:'Show the newest order first'})
  state=await rest()
  const looks=calls.filter(whole)
  assert.equal(looks.length,2)
  assert.match(looks[1].input,/Show the newest order first/)
})

test('a team at its limit asks for more requests, and accepted work ends without the last review',async t=>{
  const {start,rest,act,calls}=await joined(t,[])
  await start({requests:8})
  let state=await rest()
  assert.deepEqual([state.mandate.reason,state.mandate.used,calls.filter(whole).length],['requests',8,0])
  // The team stands, so its finished work is in front of the owner. Accepting all of it costs nothing.
  assert.deepEqual(state.mandate.asks.map(a=>a.task).sort(),['T001','T002'])
  for(const ask of state.mandate.asks)await act({action:'accept',task:ask.task,folder:ask.folder})
  state=await rest()
  assert.deepEqual([state.mandate.state,state.mandate.used,state.mandate.last?.unread,state.mandate.log.find(e=>e.kind==='skip')?.reason],['finished',8,true,'requests'])
})

test('a conflict that the remaining requests cannot correct comes to the owner and never locks finished work',async t=>{
  const {start,rest,act,calls}=await joined(t,[planted])
  await start({requests:9})
  let state=await rest()
  const [ask]=state.mandate.asks
  assert.deepEqual([calls.filter(whole).length,ask.kind,one(state,'T002').revisions??0,one(state,'T002').votes.every(v=>v.verdict==='approve')],[1,'parts',0,true])
  assert.equal((await act({action:'leave',task:ask.task,folder:ask.folder,set:ask.set})).statusCode,200)
  state=await rest()
  for(const next of state.mandate.asks)assert.equal((await act({action:'accept',task:next.task,folder:next.folder})).statusCode,200)
  state=await rest()
  assert.deepEqual([state.mandate.state,state.mandate.used],['finished',9])
})

test('an earlier version that the owner brings back is read with the other parts again',async t=>{
  const {start,rest,act,calls}=await joined(t,[])
  await start()
  let state=await rest()
  const first=one(state,'T002').folder
  await act({action:'revise',task:'T002',folder:first,note:'Show the newest order first'})
  state=await rest()
  assert.equal(calls.filter(whole).length,2)
  const answer=await act({action:'restore',task:'T002',folder:one(state,'T002').folder,version:first})
  assert.equal(answer.statusCode,200,answer.body)
  await rest()
  assert.equal(calls.filter(whole).length,3)
})

test('a correction starts by itself only when its reviews and the reports built on it can be paid too',async()=>{
  const {mendCost}=await import('../apps/api/src/last-review.mjs')
  const tasks=[{id:'T001',after:[]},{id:'T002',after:[]},{id:'T003',after:['T002']},{id:'T004',after:['T003']}]
  const items=new Map([['T001',{required:['code-reviewer']}],['T002',{required:['code-reviewer','ui-ux-designer']}],['T003',{required:['code-reviewer']}]])
  // The page 1 + 2, its report 1 + 1, the next look 1. Work that is not made yet costs nothing extra.
  assert.equal(mendCost(['T002'],tasks,items),6)
  assert.equal(mendCost(['T001','T002'],tasks,items),8)
})

test('stopping during the last review twice is not a failed review',async t=>{
  const {start,rest,act,get,calls,behavior}=await joined(t,[])
  const read=behavior.read
  let stops=0
  behavior.read=async c=>{
    if(whole(c)&&stops<2){stops++;await act({action:'stop'})}
    return read(c)
  }
  await start()
  let state=await rest()
  for(let i=0;i<2;i++){
    assert.equal((await act({action:'resume',scope:(await get()).mandate.offer.scope})).statusCode,200)
    state=await rest()
  }
  assert.deepEqual([stops,state.mandate.last.unread,state.mandate.log.filter(e=>e.kind==='skip').length],[2,false,0])
})

test('requests that the owner adds after one acceptance pay for the last review after all',async t=>{
  const {start,rest,act,calls}=await joined(t,[])
  await start({requests:8})
  let state=await rest()
  const [first]=state.mandate.asks
  await act({action:'accept',task:first.task,folder:first.folder})
  state=await rest()
  assert.deepEqual([state.mandate.last.unread,calls.filter(whole).length],[true,0])
  await act({action:'extend',requests:2})
  state=await rest()
  assert.deepEqual([state.mandate.last.unread,calls.filter(whole).length],[false,1])
})

test('parts that were read together, and a team without a workshop, need no last review',async t=>{
  const {start,rest,calls}=await fixture(t,site)
  await start()
  await rest()
  assert.equal(calls.filter(whole).length,0)
  const {separate}=await import('../apps/api/src/last-review.mjs')
  const items=new Map(['T001','T002','T003','T004'].map(id=>[id,{}])),make=(...rows)=>rows.map(([owner,...after],i)=>({id:'T00'+(i+1),owner,after}))
  assert.equal(separate(make(['frontend-developer'],['technical-writer','T001'],['qa-engineer','T001']),items),false)
  assert.equal(separate(make(['business-analyst'],['backend-developer','T001'],['frontend-developer','T001']),items),true)
  assert.equal(separate(make(['ui-ux-designer'],['backend-developer','T001'],['technical-writer','T002'],['qa-engineer','T002']),items),false)
})
