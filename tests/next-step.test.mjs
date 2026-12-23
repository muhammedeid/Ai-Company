import test from 'node:test'
import assert from 'node:assert/strict'
import {delegated,nextStep,waitingKind} from '../apps/web/src/next-step.mjs'

const task = {id:'T1',project:'demo',owner:'qa',after:[],status:'waiting',reason:'Review folder'}
const item = {id:'T1',folder:'folder',votes:[{role:'qa',verdict:'approve'}],required:['qa']}
const report = {items:[item],retryLimit:2,state:'complete'}
const check = (change={},job={},run={}) => nextStep('demo',[{...task,...job}],{...report,items:[{...item,...change}],...run})?.action

test('owner review is suggested only after visible gates pass',()=>{
  assert.equal(check(),'owner')
  assert.equal(check({stale:true}),'stale')
  assert.equal(check({votes:[]}), 'review')
  assert.equal(check({votes:[{role:'qa',verdict:'changes'}]}),'changes')
  assert.equal(check({sql:{status:'failed'}}),'sql')
  assert.equal(check({ci:'pending'}),'ci')
  assert.equal(check({ci:'failed',changes:true}),'ciFailure')
  assert.equal(check({ci:'failed',ciRepair:true,ciAttempts:2}),'limit')
  assert.equal(check({}, {reason:'other'}),'inspect')
  assert.equal(check({}, {after:['missing']}),'blocked')
  assert.equal(check({}, {}, {issues:[{id:'T1'}]}),'inspect')
})

test('uncertain sends take precedence and retries stay bounded',()=>{
  const todo={...task,id:'T2',status:'todo'}
  const decide=(reason,attempts=0,owner='qa')=>nextStep('demo',[task,todo],{
    ...report,recovery:[{id:'T2',owner,attempts,reason}]
  })
  assert.deepEqual(decide('pending'),{id:'T2',action:'uncertain'})
  assert.equal(decide('provider',2).action,'limit')
  const retry=(reason,owner='qa')=>check({},{status:'todo'},{items:[],recovery:[{id:'T1',owner,reason,attempts:1}]})
  assert.equal(retry('provider'),'retry')
  assert.equal(retry('unknown'),'inspect')
  assert.equal(retry('provider','other'),'inspect')
})

test('skip active reports, done tasks and other projects, prefer ready siblings',()=>{
  for(const run of [{occupied:true},{state:'running'},{state:'stopping'}]) assert.equal(check({}, {}, run),undefined)
  assert.equal(nextStep('demo',[{...task,status:'done'},{...task,project:'else'}],report),null)
  const todo={...task,status:'todo'}
  const idle={items:[],state:'idle'}
  assert.deepEqual(nextStep('demo',[{...todo,after:['missing']},{...todo,id:'T2'}],idle),{id:'T2',action:'preview'})
  assert.equal(nextStep('demo',[todo],{...idle,state:'interrupted'}).action,'inspect')
  assert.equal(nextStep('demo',[{...task,reason:'Review saved kickoff reply'}],idle).action,'saved')
})

test('show only missing votes and project-local dependencies',()=>{
  const delivery={...item,required:['qa','reviewer']}
  assert.deepEqual(nextStep('demo',[task],{...report,items:[delivery]}).reviewers,['reviewer'])
  const blocked={...task,after:['T2']}
  const other={...task,id:'T2',after:['T3']}
  assert.equal(nextStep('demo',[blocked,other],report).dependency,'T2')
  assert.equal(nextStep('demo',[blocked,{...other,project:'other'}],report).dependency,undefined)
})

test('one task can be asked about even when another is more urgent',()=>{
  const second={...task,id:'T2',reason:'Review second'}
  const rows={...report,items:[{...item,votes:[]},{...item,id:'T2',folder:'second'}]}
  assert.equal(nextStep('demo',[task,second],rows).id,'T1')
  assert.deepEqual(nextStep('demo',[task,second],rows,'T2'),{id:'T2',action:'owner'})
  assert.equal(nextStep('demo',[task],rows,'T9'),null)
})
test('worker reasons are recognized and owner notes stay as written',()=>{
  assert.equal(waitingKind('Review projects/demo/generated/T1-x'),'delivery')
  assert.equal(waitingKind('Review saved kickoff reply'),'reply')
  assert.equal(waitingKind('Waiting for the logo'),'')
  assert.equal(waitingKind(),'')
})

test('an active mandate hides handled work and surfaces only owner decisions',()=>{
  const tasks=[{id:'T001',project:'p',owner:'technical-writer',status:'waiting',after:[],reason:'Review f'},
    {id:'T002',project:'p',owner:'frontend-developer',status:'waiting',after:[],reason:'Review g'}]
  const report={state:'running',occupied:true,current:'T001',items:[],queue:[],mandate:{state:'active',asks:[{task:'T002',kind:'code'}]}}
  assert.deepEqual(nextStep('p',tasks,report),{id:'T002',action:'owner'})
  assert.deepEqual(nextStep('p',tasks,report,'T001'),{id:'T001',action:'mandate'})
  assert.equal(delegated(report,'T001'),true)
  assert.equal(delegated(report,'T002'),false)
  assert.equal(delegated({...report,mandate:{state:'paused',asks:[]}},'T001'),false)
  assert.equal(nextStep('p',tasks.map(t=>({...t,status:'done'})),report),null)
})
