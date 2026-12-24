import test from 'node:test'
import assert from 'node:assert/strict'
import {checkList,checksKey,corrections,explain,fits,wanted} from '../apps/api/src/acceptance.mjs'

const safe=()=>false
const html='<input id="amount"><button id="save">Save</button><p id="total"></p>'
const sources=[{task:'T001',files:[{path:'web/page.html',text:html},{path:'web/app.js',text:"make('row')"}]}]
const good={task:'T001',page:'web/page.html',about:'Saves the amount',steps:[{do:'type',id:'amount',text:'12'},{do:'click',id:'save'},{do:'shows',id:'total',text:'12'}]}

test('only safe checks about delivered pages and known ids are kept',()=>{
  assert.deepEqual(checkList([good,good],sources,safe),[good])
  // One page is enough to know what the tester meant.
  assert.deepEqual(checkList([{...good,task:'T009',page:'page.html'}],sources,safe),[good])
  assert.equal(checkList([{...good,about:undefined}],sources,safe)[0].about,'type "12" into #amount, then click #save, then #total must show "12"')
  const last=good.steps[2]
  for(const steps of [[],[{do:'click',id:'save'}],[{do:'eval',id:'total',text:'1'},last],[{...last,id:'missing'}],[{...last,id:'tot'}],[{...last,id:'a"b'}],[{...last,text:' '}],Array(13).fill(last),'x',[null]])
    assert.deepEqual(checkList([{...good,steps}],sources,safe),[],JSON.stringify(steps))
  assert.deepEqual(checkList('x',sources,safe),[])
  // An earlier check says something only while its page and every id in it are still delivered.
  assert.deepEqual([good,{...good,page:'other.html'},{...good,task:'T009'},{...good,steps:[...good.steps,{do:'shows',id:'gone',text:'1'}]}].map(c=>fits(c,sources)),[true,false,false,false])
  assert.deepEqual(checkList([good],[{task:'T001',files:[{path:'src/api.js',text:html}]}],safe),[])
  assert.equal(checkList(Array.from({length:30},(_,i)=>({...good,steps:[{do:'shows',id:'total',text:'n'+i}]})),sources,safe).length,12)
})

test('checks apply only after an independent approval, and only without open defects',()=>{
  const page={id:'T001',owner:'frontend-developer',after:[]},qa={id:'T002',owner:'qa-engineer',after:['T001']}
  const item={folder:'f',required:['code-reviewer'],votes:[{role:'code-reviewer',verdict:'approve'}],defects:[],checks:[good]}
  const list=(extra={},known)=>wanted(page,[page,qa],new Map([['T002',{...item,...extra}]]),known).length
  assert.equal(list(),1)
  assert.equal(list({votes:[]}),0)
  assert.equal(list({votes:[{role:'code-reviewer',verdict:'changes'}]}),0)
  assert.equal(list({stale:true}),0)
  assert.equal(list({defects:[{task:'T001',text:'x'}]}),0)
  assert.equal(list({},{f:true}),0)
  // The owner may have accepted a report that nobody reviewed again.
  assert.equal(wanted(page,[page,{...qa,status:'done'}],new Map([['T002',{...item,votes:[]}]])).length,1)
  assert.equal(checksKey([]),'')
  assert.notEqual(checksKey([good]),checksKey([{...good,about:'Other'}]))
})

test('the developer reads the failed checks from the record, not from the log',()=>{
  assert.match(explain([good],[1,9]),/Check 1 on web\/page\.html \(Saves the amount\): type "12" into #amount, then click #save, then #total must show "12"\.$/)
})

test('each tester gets back only the failed checks that they wrote',()=>{
  const page={id:'T001',owner:'frontend-developer',after:[]},qa=id=>({id,owner:'qa-engineer',after:['T001']})
  const other={...good,about:'Other',steps:[{do:'shows',id:'total',text:'9'}]},plain=({task,...c})=>c
  const items=new Map([['T001',{tests:[plain(good),plain(other)]}],['T002',{checks:[good]}],['T003',{checks:[other]}]])
  const send=numbers=>corrections(page,[page,qa('T002'),qa('T003')],items,numbers)
  assert.deepEqual(send([2]).map(x=>x.tester),['T003'])
  assert.match(send([2])[0].finding,/wrong expectation.*Check 2 .*Other/)
  assert.deepEqual(send([1,2]).map(x=>x.tester),['T002','T003'])
  assert.deepEqual(send([7]),[])
})
