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
import {proveWorkshop,workshopArgs} from '../apps/api/src/claude.mjs'
import {planPrompt,understandPrompt,inspect,requests,ownerTasks} from '../apps/api/src/plan-rules.mjs'
import {firstPrompt,revisePrompt,again} from '../apps/api/src/workshop-rules.mjs'

const png=Buffer.from('ffd8ffd9','hex')
async function fixture(t,rows,{shots=()=>[],used=()=>({}),trial=()=>({}),browser='/browser',brief='Studio portfolio site',material=''}={}){
  const root=mkdtempSync(path('workshop-')),env={...process.env}
  let api
  t.after(async()=>{process.env=env;try{await api?.close();await delay(30)}finally{rmSync(root,{recursive:true,force:true})}})
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills','office/fonts'])
    cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  const tasks=rows.map(([owner,after,title,maker],i)=>({id:'T00'+(i+1),project:'studio',owner,title,...(maker?{maker}:{}),status:'todo',after,route:'claude-standard',modelId:'sonnet',acceptance:'Shows the work',rationale:'Testing'}))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:'studio',brief}],tasks}))
  if(material){mkdirSync(join(root,'projects/studio/material'),{recursive:true});writeFileSync(join(root,'projects/studio/material/source.md'),material)}
  const load=file=>import(pathToFileURL(join(root,file)).href),flow=await load('scripts/workflow.mjs')
  flow.initializeWorkspace()
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'fake')
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:cli})
  const token=randomBytes(32).toString('hex'),headers={host:'127.0.0.1:4317',authorization:'Bearer '+token},calls=[],looks=[]
  const behavior={make:()=>({'index.html':'<link href="fonts/cairo.css" rel="stylesheet"><h1 id="title">v'+calls.length+'</h1>','css/site.css':'h1{color:red}'}),read:()=>'APPROVE\nLooks right',text:role=>JSON.stringify({summary:'Draft',files:[{path:'docs/'+role+'.md',content:'# '+role}]})}
  const executeClaude=async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    const tools=args[args.indexOf('--tools')+1],role=input.match(/Role: ([a-z-]+)/)?.[1]
    const call={tools,role,input,model:args[args.indexOf('--model')+1],cwd:opts.cwd,seen:tools?readdirSync(opts.cwd,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(opts.cwd.length+1).replaceAll(sep,'/')).sort():[]}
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
  api=buildApi({token,executeClaude,mandateOptions:{interval:10},workshop:{prove:async()=>state.proven,camera,browser:()=>browser,trial:async input=>trial(input)}})
  const url='/v1/worker/studio',get=async()=>(await api.inject({method:'GET',url,headers})).json()
  const shelf=(name='',payload)=>api.inject({method:payload?'POST':'GET',url:'/v1/examples'+name,headers,...(payload?{payload}:{})})
  const post=(name,payload)=>api.inject({method:'POST',url:url+name,headers,payload}),act=payload=>post('/mandate',payload)
  const start=async(extra={})=>act({action:'start',requests:30,antigravity:false,opus:true,workshop:true,consent:true,scope:(await get()).mandate.offer.scope,...extra})
  const until=async ok=>{for(let i=0;i<500;i++){const s=await get();if(ok(s))return s;await delay(10)}const s=await get();throw Error(JSON.stringify([s.state,s.error,s.issues,s.mandate]))}
  return {root,calls,looks,behavior,shelf,get,post,act,start,until,flow,state,rest:()=>until(s=>!s.occupied&&s.mandate.phase!=='working')}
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
  assert.match(calls[1].input,/has no a favicon[\s\S]*demanding art director/)
  assert.match(fix.input,/a small correction is not a redesign/)
  assert.equal(calls.indexOf(fix)+1,calls.findIndex((c,i)=>i>calls.indexOf(fix)&&c.tools==='Read,Glob,Grep'))
})

test('the plan gives a hard part to Opus, and Sonnet builds the rest',async t=>{
  const {calls,behavior,start,rest}=await fixture(t,[['backend-developer',[],'Booking engine','opus'],['frontend-developer',[],'Booking page','google']])
  behavior.make=(call,{cwd})=>({[(/[\\/]T001-/.test(cwd)?'api/':'')+'index.html']:'<h1 id="title">v'+calls.length+'</h1>'})
  await start()
  const state=await rest()
  assert.deepEqual(state.mandate.log.filter(e=>e.kind==='draft').map(e=>[e.task,e.provider,e.reason]),[['T001','opus','plan'],['T002','sonnet','private']])
  assert.deepEqual(state.items.map(e=>e.votes.find(v=>v.role==='code-reviewer').provider),['sonnet','opus'])
  assert.ok(calls.length)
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
  assert.match(calls[1].input,/Portfolio site.*Shows the work/s)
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

test('a program that only claims success does not pass the folder check',{skip:process.platform==='win32'},async t=>{
  const root=mkdtempSync(path('workshop-proof-')),env={...process.env}
  t.after(()=>{process.env=env;rmSync(root,{recursive:true,force:true})})
  writeFileSync(join(root,'claude'),'#!/bin/sh\necho \'{"type":"result","subtype":"success","is_error":false,"result":"done"}\'\n',{mode:0o755})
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
