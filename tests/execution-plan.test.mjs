import test from 'node:test'
import assert from 'node:assert/strict'
import {executionPlan} from '../apps/web/src/rooms/execution-plan.mjs'

const job=(id,owner,after=[],provider='sonnet')=>({id,owner,after,provider,payload:'PRIVATE',memory:'PRIVATE'})

test('execution plan exposes dependencies without moving approved calls',()=>{
  const input=[job('A','analyst',['prior'],'saved'),job('B','backend',['A']),
    job('C','frontend',['A'],'agy:demo'),job('D','qa',['C','B','B'])]
  const prior=JSON.stringify(input)
  const p=executionPlan(input)
  assert.equal(JSON.stringify(input),prior)
  assert.equal(JSON.stringify(p).includes('PRIVATE'),false)
  assert.deepEqual(p.steps.map(s=>s.id),['A','B','C','D'])
  assert.deepEqual(p.steps.map(s=>s.waits),[[],[1],[1],[2,3]])
  assert.deepEqual(p.steps[0].inputs,['prior'])
  assert.deepEqual(p.independent,[[2,3]])
  assert.equal(p.saved,1)
  assert.equal(p.calls,3)
  assert.deepEqual(p.providers,[{name:'sonnet',count:2},{name:'agy:demo',count:1}])
})

test('reviews, rework and shared specialists remain ordered',()=>{
  const p=executionPlan([job('A','qa'),job('A','author'),job('A','reviewer'),job('B','qa'),job('C','ops',['A'])])
  assert.equal(p.tasks,3)
  assert.equal(p.calls,5)
  assert.deepEqual(p.steps.map(s=>s.waits),[[],[1],[2],[1],[3]])
  assert.deepEqual(p.independent,[[2,4]])
})

test('empty and saved batches cost no calls, forward references have no projection',()=>{
  assert.equal(executionPlan([]).calls,0)
  assert.deepEqual(executionPlan([job('A','qa',[],'saved')]).providers,[])
  assert.equal(executionPlan([job('B','dev',['A']),job('A','analyst')]),null)
})
