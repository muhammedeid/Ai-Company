import test from 'node:test'
import assert from 'node:assert/strict'
import {decideBatch} from '../apps/api/src/ci-routing.mjs'
import {decide} from '../apps/api/src/routing.mjs'
const agy='agy:gemini-4-hydrogen-medium'
const providers=['instinct',agy,'sonnet','haiku','opus']
const opts={ciBenchmark:true,shared:true,antigravity:true,opus:true,claudeLimit:1}
const task={owner:'qa-engineer',title:'Test CI retry conditions'}
test('strict CI sample requirement holds unmeasured routes without expanding access',()=>{
  const strict={...opts,requireEvidence:true}
  const unmeasured=decideBatch(task,['agy:other','sonnet'],strict,0)
  assert.equal(unmeasured.hold,'evidence')
  assert.equal(unmeasured.provider,'agy:other')
  const fast=decideBatch(task,providers,strict,0)
  assert.equal(fast.evidence.model,fast.provider)
  assert.equal(fast.provider,'sonnet')
  const original=decideBatch(task,providers,{...strict,ciBenchmark:false},0)
  assert.equal(original.evidence.model,agy)
  assert.equal(original.provider,agy)
  const risk={...task,owner:'security-engineer'}
  assert.deepEqual(decideBatch(risk,providers,strict,0),decide(risk,providers,strict,0))
  assert.equal(decideBatch(task,['sonnet'],{...strict,antigravity:false,shared:false},1).hold,'budget')
})

test('CI evidence is opt-in, scoped and tied to a measured model',()=>{
  for(const [t,p,o] of [
    [task,providers,{...opts,ciBenchmark:false}],
    [{...task,title:'CI build'},providers,opts],
    [{...task,title:'Retry unit tests'},providers,opts],
    [task,['agy:other','sonnet'],opts],
    [task,['instinct','sonnet'],opts],
    [task,['instinct','sonnet'],{...opts,shared:false,antigravity:false}]
  ])assert.deepEqual(decideBatch(t,p,o,0),decide(t,p,o,0))
  assert.deepEqual(decideBatch(task,providers,opts,0).benchmark,{previous:agy,correct:8016,total:8016,ms:3026})
  const result=decideBatch({...task,title:'Classify CI errors'},providers,{...opts,antigravity:false},0)
  assert.equal(result.provider,'sonnet')
  assert.deepEqual(result.benchmark,{previous:'instinct',correct:5,total:5,ms:5023})
})
test('CI evidence respects risk, opt-ins and budget, including missing providers',()=>{
  for(const owner of ['devops-engineer','security-engineer','business-analyst','qa-engineer','backend-developer'])
    for(const shared of [true,false])for(const antigravity of [true,false])
      for(const used of [0,1])for(const p of [providers,['instinct'],[agy],['sonnet'],[]]){
        const t={...task,owner},o={...opts,shared,antigravity}
        const base=decide(t,p,o,used),result=decideBatch(t,p,o,used)
        if(base.hold||!['routine','implementation'].includes(base.tier))assert.deepEqual(result,base)
        if(result.provider!==base.provider){
          assert.equal(result.provider,'sonnet')
          assert.ok(p.includes('sonnet')&&used<o.claudeLimit)
        }
      }
})
