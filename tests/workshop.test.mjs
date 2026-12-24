import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {cpSync,existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'
import {findBrowser,photograph} from '../apps/api/src/camera.mjs'
import {clean} from '../apps/api/src/artifacts.mjs'
import {proveWorkshop,workshopArgs} from '../apps/api/src/claude.mjs'
import {planPrompt,understandPrompt,inspect,requests,ownerTasks} from '../apps/api/src/plan-rules.mjs'
import {firstPrompt,revisePrompt,again} from '../apps/api/src/workshop-rules.mjs'

const png=Buffer.from('ffd8ffd9','hex')
async function fixture(t,rows,{shots=()=>[],browser='/browser',brief='Studio portfolio site',material=''}={}){
  const root=mkdtempSync(path('workshop-')),env={...process.env}
  let api
  t.after(async()=>{process.env=env;try{await api?.close();await delay(30)}finally{rmSync(root,{recursive:true,force:true})}})
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills','office/fonts'])
    cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  const tasks=rows.map(([owner,after,title],i)=>({id:'T00'+(i+1),project:'studio',owner,title,status:'todo',after,route:'claude-standard',modelId:'sonnet',acceptance:'Shows the work',rationale:'Testing'}))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:'studio',brief}],tasks}))
  if(material){mkdirSync(join(root,'projects/studio/material'),{recursive:true});writeFileSync(join(root,'projects/studio/material/source.md'),material)}
  const load=file=>import(pathToFileURL(join(root,file)).href),flow=await load('scripts/workflow.mjs')
  flow.initializeWorkspace()
  writeFileSync(join(root,'claude'),'fake')
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:join(root,'claude')})
  const token=randomBytes(32).toString('hex'),headers={host:'127.0.0.1:4317',authorization:'Bearer '+token},calls=[],looks=[]
  const behavior={make:()=>({'index.html':'<link href="fonts/cairo.css" rel="stylesheet"><h1 id="title">v'+calls.length+'</h1>','css/site.css':'h1{color:red}'}),read:()=>'APPROVE\nLooks right',text:role=>JSON.stringify({summary:'Draft',files:[{path:'docs/'+role+'.md',content:'# '+role}]})}
  const executeClaude=async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    const tools=args[args.indexOf('--tools')+1],role=input.match(/Role: ([a-z-]+)/)?.[1]
    const call={tools,role,input,model:args[args.indexOf('--model')+1],cwd:opts.cwd,seen:tools?readdirSync(opts.cwd,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(opts.cwd.length+1)).sort():[]}
    calls.push(call)
    let result
    if(tools.includes('Write')){
      for(const [name,text] of Object.entries(await behavior.make(call,opts))){mkdirSync(dirname(join(opts.cwd,name)),{recursive:true});writeFileSync(join(opts.cwd,name),text)}
      result='Handoff '+calls.length
    }else result=await (tools?behavior.read:x=>behavior.text(x.role))(call)
    return {type:'result',subtype:'success',is_error:false,result,num_turns:7,usage:{output_tokens:500}}
  }
  const camera=async({files,pages,out})=>{
    looks.push({files:files.map(f=>f.path),pages})
    writeFileSync(join(out,'1-desktop-1.jpg'),png)
    return {pictures:[{name:'1-desktop-1.jpg',page:pages[0],view:'desktop',about:'top'}],findings:shots(looks.length)}
  }
  const {buildApi}=await load('apps/api/src/server.mjs')
  const state={proven:true}
  api=buildApi({token,executeClaude,mandateOptions:{interval:10},workshop:{prove:async()=>state.proven,camera,browser:()=>browser}})
  const url='/v1/worker/studio',get=async()=>(await api.inject({method:'GET',url,headers})).json()
  const post=(name,payload)=>api.inject({method:'POST',url:url+name,headers,payload}),act=payload=>post('/mandate',payload)
  const start=async(extra={})=>act({action:'start',requests:30,antigravity:false,opus:true,workshop:true,consent:true,scope:(await get()).mandate.offer.scope,...extra})
  const until=async ok=>{for(let i=0;i<500;i++){const s=await get();if(ok(s))return s;await delay(10)}const s=await get();throw Error(JSON.stringify([s.state,s.error,s.issues,s.mandate]))}
  return {root,calls,looks,behavior,get,post,act,start,until,flow,state,rest:()=>until(s=>!s.occupied&&s.mandate.phase!=='working')}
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
  // A direction is an example, not a file beside the page.
  assert.ok(!build.input.includes('delivered beside yours'))
  assert.deepEqual(calls.map(c=>c.role??'again'),['frontend-developer','again','code-reviewer','ui-ux-designer','qa-engineer','code-reviewer'])
  assert.deepEqual(state.items[1].votes.map(v=>v.role),['code-reviewer','ui-ux-designer'])
  assert.match(calls[2].input,/judged by a colleague/)
  assert.ok(calls[4].seen.includes('reference/T002/site.html'))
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
  assert.equal(fix.model,'opus')
  assert.ok(['index.html','css/site.css','pictures/1-desktop-1.jpg'].every(f=>fix.seen.includes(f)))
  assert.equal(looks,2)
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
  const files=[{path:'index.html',content:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="gone.css"><img src="https://example.com/a.png"><main style="width:3000px;height:2000px">Hello</main><script>missing()</script>'}]
  // A healthy page gives no finding. A false one would cost the owner another request.
  const clean=await photograph({files:[{path:'index.html',content:'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Clean</title><h1>Clean page</h1>'}],pages:['index.html'],out})
  assert.deepEqual(clean.findings,[])
  // A name that cannot be decoded once ended the whole Office.
  files.push({path:'odd.html',content:'<h1>Odd</h1><img src="100%.png"><script>window.open("/index.html");top.location="https://example.org/"</script>'})
  const odd=await photograph({files,pages:['odd.html'],out})
  assert.ok(odd.pictures.length>=4&&odd.findings.some(f=>f.includes('100%.png')))
  const {pictures,findings}=await photograph({files,pages:['index.html'],out})
  assert.ok(pictures.some(p=>p.view==='phone')&&pictures.some(p=>p.name==='1-desktop-0a.jpg'))
  assert.ok(pictures.every(p=>existsSync(join(out,p.name))&&readFileSync(join(out,p.name)).length>1000))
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
