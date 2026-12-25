import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {atTop,filesOf,office,show,solo,startOf} from '../scripts/blind-pair.mjs'

function pair(t){
  const folder=mkdtempSync(join(tmpdir(),'pair-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  writeFileSync(join(folder,'idea.md'),'A page for shift handover\n')
  mkdirSync(join(folder,'office','css'),{recursive:true})
  writeFileSync(join(folder,'office','index.html'),'<link rel="stylesheet" href="css/a.css"><h1>First</h1>')
  writeFileSync(join(folder,'office','css','a.css'),'h1{color:navy}')
  return {folder,notes:()=>JSON.parse(readFileSync(join(folder,'notes.json'),'utf8'))}
}
const page=async place=>(await fetch(place)).text()

test('one session gets only the idea, works in its own folder and runs once',async t=>{
  const {folder,notes}=pair(t),asked=[]
  const work=async input=>{asked.push(input);writeFileSync(join(input.cwd,'index.html'),'<h1>Second</h1>');return {turns:9,output:1200}}
  await solo(folder,work)
  assert.equal(asked.length,1)
  assert.deepEqual([asked[0].modelId,asked[0].write,asked[0].cwd],['opus',true,join(folder,'solo')])
  assert.match(asked[0].prompt,/^A page for shift handover\n\nBuild the complete result/)
  assert.deepEqual([notes().solo.requests,notes().solo.turns],[1,9])
  await assert.rejects(solo(folder,work),/already there/)
  assert.equal(asked.length,1)
  assert.deepEqual(filesOf(join(folder,'office')).map(f=>f.path).sort(),['css/a.css','index.html'])
})

test('a session that breaks off is counted, and its half result is never shown as the work of one session',async t=>{
  const {folder,notes}=pair(t)
  await assert.rejects(solo(folder,async({cwd})=>{writeFileSync(join(cwd,'index.html'),'<h1>Half</h1>');throw Error('timeout')}),/broke off \(timeout\)\. It counts as a request/)
  assert.deepEqual([notes().solo.requests,notes().solo.broke],[1,'timeout'])
  await assert.rejects(show(folder),/not complete/)
  await assert.rejects(solo(folder,async()=>({})),/already there/)
  renameSync(join(folder,'solo'),join(folder,'broken'))
  await solo(folder,async({cwd})=>{writeFileSync(join(cwd,'index.html'),'<h1>Whole</h1>');return {turns:5,output:900}})
  assert.deepEqual([notes().solo.requests,notes().solo.broke],[2,undefined])
  const window=await show(folder)
  window.close()
})

test('one session may get as many requests as the Office, and a break keeps its last whole version',async t=>{
  const start=()=>{const {folder,notes}=pair(t),asked=[];return {folder,notes,asked,
    file:()=>readFileSync(join(folder,'solo','index.html'),'utf8'),names:()=>filesOf(join(folder,'solo')).map(f=>f.path),
    run:(most,act)=>solo(folder,async input=>{asked.push(input);const n=asked.length;return {turns:1,output:10,...act(n,html=>writeFileSync(join(input.cwd,'index.html'),html),input)}},24,most,async(files,out)=>{
      assert.ok(files.every(f=>!f.path.startsWith('chat-pictures/')))
      writeFileSync(join(out,'1-phone-1.jpg'),'x')
      return [{name:'1-phone-1.jpg',page:'index.html',view:'phone',about:'at the start'}]})}}
  // It stops by itself when it would change nothing.
  let one=start()
  await one.run(10,(n,write,{cwd})=>{if(n===2)assert.equal(readFileSync(join(cwd,'chat-pictures','1-phone-1.jpg'),'utf8'),'x');if(n<3)write('<h1>'+n+'</h1>');return n<3?{}:{text:'DONE'}})
  assert.deepEqual([one.asked.length,one.file(),one.names()],[3,'<h1>2</h1>',['index.html']])
  assert.deepEqual([one.notes().solo.requests,one.notes().solo.turns,one.notes().solo.ended],[3,3,'done'])
  assert.match(one.asked[1].prompt,/chat-pictures\/1-phone-1\.jpg: index\.html, phone, at the start[^]*answer only DONE/)
  assert.doesNotMatch(one.asked[1].prompt,/Office|fault|visitor/)
  // Never more than was approved.
  one=start()
  await one.run(2,(n,write)=>{write('<h1>'+n+'</h1>')})
  assert.deepEqual([one.asked.length,one.file(),one.notes().solo.ended],[2,'<h1>2</h1>','limit'])
  one=start()
  await one.run(4,(n,write)=>{write('<h1>'+n+'</h1>');if(n===3)throw Error('timeout')})
  assert.deepEqual([one.file(),one.names(),one.notes().solo.requests,one.notes().solo.broke],['<h1>2</h1>',['index.html'],3,undefined])
  assert.match(one.notes().solo.ended,/timeout/)
  // A run that is killed has already counted its request and shows no half result.
  one=start()
  await one.run(2,(n,write)=>{write('<h1>'+n+'</h1>');assert.deepEqual([one.notes().solo.requests,one.notes().solo.broke],[n,'stopped from outside'])})
  assert.equal(one.notes().solo.broke,undefined)
  await assert.rejects(start().run(11,()=>{}),/1 to 10/)
})

test('the window names nobody before the choice, keeps its order and keeps the first choice',async t=>{
  const {folder,notes}=pair(t)
  // One maker used a folder and the other did not. The address may not show that.
  mkdirSync(join(folder,'solo','web','css'),{recursive:true})
  writeFileSync(join(folder,'solo','web','index.html'),'<link rel="stylesheet" href="css/b.css"><script src="../shared.js"></script><h1>Second</h1>')
  writeFileSync(join(folder,'solo','web','css','b.css'),'h1{color:teal}')
  writeFileSync(join(folder,'solo','shared.js'),'let shared')
  const wide=view=>'index.html ('+view+'): the page is 12px wider than the screen because of table'
  writeFileSync(join(folder,'notes.json'),JSON.stringify({solo:{requests:1,minutes:6,ended:'broke off later: x'},office:{requests:14,minutes:31},tried:{office:{},solo:{cut:true}},
    faults:{office:[wide('desktop'),wide('phone')],solo:['index.html (phone): "Save" (button#save) does nothing when it is pressed']}}))
  let window=await show(folder,{lang:'en'})
  t.after(()=>window.close())
  const first=await Promise.all(window.sites.map(page)),html=await page(window.origin),{order}=notes()
  assert.deepEqual(first.map(x=>/First/.test(x)?'office':'solo'),order)
  // The words of this window may not tell, and neither may the addresses.
  assert.ok(!/office|solo|opus|requests|المكتب/i.test(html),html.match(/.{20}(office|solo|opus|requests|المكتب).{20}/i)?.[0])
  assert.deepEqual(window.sites.map(s=>new URL(s).pathname),['/index.html','/index.html'])
  const second=new URL(window.sites[order.indexOf('solo')])
  assert.deepEqual(await Promise.all(['css/b.css','../shared.js'].map(name=>page(new URL(name,second)))),['h1{color:teal}','let shared'])
  // A version can neither replace this window nor open one that is free of these limits.
  assert.match(html,/sandbox='allow-scripts [^']*'/)
  assert.ok(!/allow-top-navigation|escape-sandbox/.test(html))
  window.close()
  window=await show(folder,{lang:'en'})
  assert.deepEqual((await Promise.all(window.sites.map(page))).map(x=>/First/.test(x)?'office':'solo'),order)

  const choose=(value,headers={origin:window.origin})=>fetch(window.origin+'/choice',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({value,why:'Clearer'})})
  assert.equal((await choose(1,{})).status,404)
  assert.equal((await choose(1,{origin:new URL(window.sites[0]).origin})).status,404)
  assert.equal((await choose(7)).status,400)
  assert.equal(notes().choice,undefined)
  const said=await (await choose(2)).json()
  assert.equal((await window.chosen).picked,order[1])
  assert.equal(notes().choice.why,'Clearer')
  assert.match(said.head,order[1]==='office'?/The Office/:/One Opus session/)
  const rows=JSON.stringify(said.rows)
  assert.match(rows,/"14"/)
  // A trial that broke off never looks like a clean one, and a fault on both screens is one fault.
  assert.match(rows,/"1 \(only a part was tried\): \\"Save\\" \(button#save\) does nothing when it is pressed \(on a phone\)"/)
  assert.match(rows,/"1: the page is 12px wider than the screen because of table"/)
  assert.match(said.notes.join('\n'),/last whole version\.\n[^]*favours the Office/)
  // By now the names are known, so another answer changes nothing.
  assert.equal((await choose(1)).status,200)
  assert.equal(notes().choice.picked,order[1])
})

test('the result of the Office counts with its plan, and only when the Office has finished with it',t=>{
  const folder=mkdtempSync(join(tmpdir(),'pair-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const task=(id,owner,status='waiting')=>({id,owner,status,project:'shift'}),ask=(id,reason)=>({kind:'ask',task:id,reason})
  const run=(tasks,log,terms={planning:4,minutes:2.5},earlier={})=>office(folder,'shift',terms,name=>({board:{tasks:[...tasks,{...task('T009','frontend-developer','todo'),project:'other'}]},
    worker:{items:tasks.map(({id})=>({id,files:[]}))},mandate:{used:9,worked:660000,log,...earlier}})[/(board|worker|mandate)/.exec(name)[1]])
  const page=task('T001','frontend-developer'),test=task('T002','qa-engineer')
  const {made,numbers}=run([page,test],[{kind:'draft',task:'T001'},{kind:'revise',task:'T001'},ask('T001','code')])
  assert.deepEqual(made.map(e=>e.id),['T001'])
  assert.deepEqual(numbers,{requests:13,planning:4,minutes:13.5,tasks:2,corrections:1,decisions:1})
  assert.equal(run([{...page,status:'done'}],[]).made.length,1)
  // Everything that only the owner can say is a finished result, also how the page looks.
  for(const reason of ['look','remarks','sensitive'])assert.equal(run([page],[ask('T001',reason)]).made.length,1)
  // An earlier mandate of the same project counts too, and an unknown time is left open.
  assert.deepEqual([run([page],[ask('T001','code')],undefined,{spent:7}).numbers.requests,run([page],[ask('T001','code')],undefined,{worked:undefined}).numbers.minutes],[20,undefined])
  assert.throws(()=>run([page],[ask('T001','code'),{kind:'revise',task:'T001'}]),/still works on T001/)
  assert.throws(()=>run([page],[ask('T001','stuck')]),/still works on T001/)
  assert.throws(()=>run([test],[]),/no code/)
  assert.throws(()=>run([page],[ask('T001','code')],{planning:4,minutes:NaN}),/--planning-minutes/)
  assert.equal(startOf(['z.html','web/deep/index.html','web/index.html','about.html'].map(path=>({path}))),'web/index.html')
  assert.equal(startOf(['js/a.js','plan.html'].map(path=>({path}))),'plan.html')
  assert.deepEqual(atTop([{path:'plan a.html'}]),{start:'plan%20a.html',files:[{path:'plan a.html'}]})
})
