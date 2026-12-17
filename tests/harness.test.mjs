import test from 'node:test'
import assert from 'node:assert/strict'
import {executionFor,planQueue} from '../apps/api/src/harness.mjs'
import {textDispatcher} from '../apps/api/src/text-dispatch.mjs'

test('execution policy is immutable and distinguishable from model selection',()=>{
  const queue=['saved','sonnet','opus','haiku','agy:Gemini (High)','instinct'].map(provider=>({provider}))
  const plans=planQueue(queue)
  assert.deepEqual(plans.map(r=>r.execution.id),['local-reuse','claude-restricted','claude-restricted','claude-restricted','antigravity-plan','instinct-shared'])
  assert.deepEqual(plans.map(r=>r.execution.maxCalls),[0,1,1,1,1,1])
  assert.equal(plans.filter(r=>r.execution.shared).length,1)
  assert.ok(queue.every(row=>!row.execution))
  for(const {execution} of plans){
    assert.ok(Object.isFrozen(execution))
    assert.equal(execution.commandAccess,false)
    assert.equal(execution.workspaceWrite,false)
  }
})

test('unavailable agents, malformed models and cross-provider execution are rejected before transport',async()=>{
  let calls=0
  const invoke=()=>{calls++;return 'ok'}
  const send=textDispatcher({claude:invoke,antigravity:invoke,instinct:invoke})
  const base={provider:'sonnet',role:'qa-engineer',prompt:'fixture',consent:true,recheck:()=>{}}
  for(const provider of ['saved','agy:','agy:../tool','agy:x\n','freehand','native-agent','unknown']){
    await assert.rejects(send({...base,provider}))
  }
  for(const harness of ['antigravity-plan','instinct-shared','local-reuse','freehand','native-agent','',null]){
    await assert.rejects(send({...base,harness}))
  }
  assert.equal(calls,0)
  for(const provider of ['sonnet','instinct','agy:demo']){
    assert.equal(await send({...base,provider,harness:executionFor(provider).id}),'ok')
  }
  assert.equal(calls,3)
})
