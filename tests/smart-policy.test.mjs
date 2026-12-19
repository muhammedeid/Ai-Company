import test from 'node:test'
import assert from 'node:assert/strict'
import {planSmart,sensitiveContext,suggestAlternative} from '../apps/api/src/smart-policy.mjs'

const task={title:'Classify CS1002 and NETSDK1045',owner:'qa-engineer'}
const agy='agy:gemini-4-hydrogen-medium'
const options={shared:false,claudeLimit:2}
test('cooldown advice narrows preferences and preserves evidence and capacity',()=>{
  const prefs={...options,antigravity:true,shared:true,callLimit:2}
  const suggest=(overrides={},used=0,calls=0,providers=[agy,'instinct','haiku','sonnet'])=>
    suggestAlternative({...task,title:'CI classify failures'},providers,{...prefs,...overrides},used,calls,agy,p=>p===agy)
  assert.deepEqual(suggest(),{provider:'haiku',antigravity:false})
  assert.equal(suggest({requireEvidence:true}),undefined)
  assert.equal(suggest({},2),undefined)
  assert.equal(suggest({},0,2),undefined)
  assert.equal(suggest({recover:'T001'}),undefined)
  assert.equal(suggest({},0,0,[agy,'instinct']),undefined)
  assert.equal(suggestAlternative(task,[agy,'sonnet'],prefs,0,0,agy,()=>true),undefined)
  assert.equal(suggestAlternative(task,[agy,'sonnet'],prefs,0,0,agy,()=>false),undefined)
})

test('advice can drop a speed preference but never adds provider access',()=>{
  const ci={...task,title:'CI classify error codes'}
  const prefs={...options,ciBenchmark:true,antigravity:true,requireEvidence:true}
  const providers=['sonnet',agy]
  const paused=p=>p==='sonnet'
  assert.equal(planSmart(ci,providers,prefs,0).provider,'sonnet')
  assert.deepEqual(suggestAlternative(ci,providers,prefs,0,0,'sonnet',paused),{provider:agy,antigravity:true})
  assert.equal(suggestAlternative(ci,providers,options,0,0,'sonnet',paused),undefined)
  assert.equal(suggestAlternative({...ci,title:'Private customer data'},providers,prefs,0,0,'sonnet',paused),undefined)
})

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
