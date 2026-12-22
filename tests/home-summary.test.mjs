import test from 'node:test'
import assert from 'node:assert/strict'
import {suggestId,summarize} from '../apps/web/src/home/summary.mjs'
import {presetOf,presets} from '../apps/web/src/rooms/presets.mjs'

const task=(id,project,status='todo',more={})=>({id,project,owner:'cto',title:id,after:[],status,...more})
const report=(more={})=>({state:'idle',queue:[],items:[],recovery:[],issues:[],retryLimit:2,...more})
const item=(id,more={})=>({id,owner:'cto',folder:'/tmp/'+id,files:[{}],required:[],votes:[],...more})

test('owner decisions come first, then open work, then new work',()=>{
  const projects=['new','open','review'].map(id=>({id,brief:id}))
  const tasks=[task('T1','new'),task('T2','open','doing'),task('T3','review','waiting',{reason:'Review /tmp/T3'})]
  const result=summarize(projects,tasks,{new:report(),open:report(),review:report({items:[item('T3')]})})
  assert.deepEqual(result.steps.map(s=>[s.id,s.action,s.attention]),[['T3','owner',true],['T2','active',false],['T1','preview',false]])
  assert.deepEqual(result.deliveries.map(d=>[d.id,d.accepted,d.files]),[['T3',false,1]])
})

test('a running batch is reported without a competing step',()=>{
  const result=summarize([{id:'a'}],[task('T1','a')],{a:report({state:'running',current:'T1',queue:['T1']})})
  assert.deepEqual(result,{steps:[],running:[{project:'a',id:'T1',queued:1}],deliveries:[]})
})

test('missing reports and foreign deliveries add nothing',()=>{
  assert.deepEqual(summarize([{id:'a'}],[task('T1','a')],{}),{steps:[],running:[],deliveries:[]})
  const result=summarize([{id:'a'}],[task('T1','a','done'),task('T9','b')],{a:report({items:[item('T9'),item('T1')]})})
  assert.deepEqual(result.deliveries.map(d=>[d.id,d.accepted]),[['T1',true]])
})

test('suggested project IDs are free, including archived names',()=>{
  assert.equal(suggestId([]),'project-1')
  assert.equal(suggestId(['project-1','x','project-2']),'project-3')
})

test('presets keep shared bots and unreviewed input off',()=>{
  for(const [name,value] of Object.entries(presets)){
    assert.equal(presetOf(value),name)
    assert.equal(value.shared||value.antigravity||value.drafts,false)
    assert.equal(value.reuse,true)
  }
  assert.equal(presetOf({...presets.balanced,shared:true}),undefined)
})
