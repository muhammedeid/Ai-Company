import test from 'node:test'
import assert from 'node:assert/strict'
import {textDispatcher} from '../apps/api/src/text-dispatch.mjs'

test('one text dispatch preserves role, review context and provider boundaries',async()=>{
  const calls=[]
  const request=textDispatcher({
    claude:(...args)=>calls.push(['claude',...args]),
    antigravity:(...args)=>calls.push(['agy',...args]),
    instinct:(...args)=>calls.push(['instinct',...args])
  })
  const base={role:'qa-engineer',prompt:'  synthetic  ',consent:true,recheck:()=>{}}
  for(const provider of ['sonnet','agy:demo','instinct'])await request({...base,provider})
  assert.equal(calls.length,3)
  assert.equal(calls[0][1].prompt,'Role: qa-engineer\n  synthetic  ')
  assert.equal(calls[1][1].prompt,calls[0][1].prompt)
  assert.equal(calls[1][1].provider,'agy:demo')
  assert.deepEqual(calls[2].slice(3),[base.role,base.prompt,base.recheck,true])
  await request({...base,role:undefined,provider:'sonnet',artifactContext:true})
  assert.equal(calls[3][1].prompt,base.prompt)
  assert.equal(calls[3][1].artifactContext,true)
})

test('reject unapproved, stale or unknown requests and never retry failed dispatches',async()=>{
  let calls=0
  const fail=()=>{calls++;throw Error('provider unavailable')}
  const request=textDispatcher({claude:fail,antigravity:fail,instinct:fail})
  const base={provider:'sonnet',role:'qa-engineer',prompt:'synthetic',consent:true,recheck:()=>{}}
  for(const patch of [{consent:false},{recheck:()=>{throw Error('stale')}},{provider:'freehand'},
    {provider:'instinct',role:undefined},{provider:'agy:'},{prompt:'x'.repeat(8000)}]){
    await assert.rejects(request({...base,...patch}))
  }
  assert.equal(calls,0)
  await assert.rejects(request(base),/provider unavailable/)
  assert.equal(calls,1)
})
