import test from 'node:test'
import assert from 'node:assert/strict'
import {planSmart,sensitiveContext} from '../apps/api/src/smart-policy.mjs'

const task={title:'Classify CS1002 and NETSDK1045',owner:'qa-engineer'}
const agy='agy:gemini-4-hydrogen-medium'
const options={shared:false,claudeLimit:2}
test('one related run is descriptive only and model specific',()=>{
  const result=planSmart(task,['sonnet'],options,1)
  assert.equal(result.provider,'sonnet')
  assert.deepEqual(result.policy,{rule:'standard',call:2,limit:2,sample:{run:'50160472479',passed:67,total:67,ms:7899}})
  assert.equal(planSmart(task,[agy],{...options,antigravity:true},0).policy.sample.ms,30023)
  assert.equal(planSmart(task,['haiku','sonnet'],options,0).policy.sample,undefined)
  assert.equal(planSmart({...task,title:'Classify CS1002'},['sonnet'],options,0).policy.sample,undefined)
  assert.equal(planSmart(task,['sonnet'],options,2).hold,'budget')
  assert.equal(planSmart(task,[],options,0).hold,'provider')
})
test('sensitive context stops shared selection without substitution or disclosing content',()=>{
  for(const part of ['Private brief','معلومات سرية','Customer data','RBAC','Production deployment']){
    const plan=planSmart(task,['instinct','sonnet'],{...options,shared:true},0,[part])
    assert.equal(plan.hold,'privateContext')
    assert.equal(plan.provider,'instinct')
    assert.ok(!JSON.stringify(plan).includes(part))
    assert.equal(sensitiveContext([JSON.stringify([{text:part}])]),true)
  }
  assert.equal(planSmart(task,['instinct'],{...options,shared:true},0,['synthetic']).policy.rule,'shared')
})
