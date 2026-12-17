import test from 'node:test'
import assert from 'node:assert/strict'
import {collect,prompt,unpack} from '../scripts/harness-capture.mjs'

test('each provider requires consent and a reservation before sending',async()=>{
  const events=[],rows=[]
  const opts={check:async()=>'signed-in',log:()=>{},confirm:async()=>'',
    reserve:()=>events.push('reserve'),save:r=>rows.push(r),
    send:async text=>{assert.equal(text,prompt);events.push('send');return 'module.exports = () => []'}}
  assert.equal(await collect('claude-code',opts),false)
  assert.deepEqual(events,[])
  opts.confirm=async()=>'SEND'
  for(const id of ['claude-code','antigravity'])await collect(id,opts)
  assert.deepEqual(events,['reserve','send','reserve','send'])
  assert.deepEqual(unpack(JSON.stringify(rows)),rows)
  assert.throws(()=>unpack(JSON.stringify([rows[0],rows[0]])))
  for(const patch of [{source:'different'},{id:'freehand'},{model:'other'},{promptHash:''},{ms:-1}]){
    assert.throws(()=>unpack(JSON.stringify([{...rows[0],...patch}])))
  }
  await assert.rejects(collect('antigravity',{...opts,reserve:()=>{throw Error('duplicate')}}))
  assert.equal(events.length,4)
})

test('failed or invalid responses are never retried or saved',async()=>{
  let calls=0,saved=0
  const opts={check:async()=>'signed-in',log:()=>{},confirm:async()=>'SEND',
    reserve:()=>{},save:()=>saved++,send:async()=>{calls++;throw Error('timeout')}}
  await assert.rejects(collect('claude-code',{...opts,check:async()=>'missing'}))
  await assert.rejects(collect('freehand',opts))
  await assert.rejects(collect('claude-code',opts))
  assert.equal(calls,1)
  for(const text of ['','x'.repeat(16385),'\x1b[31munsafe'])await assert.rejects(collect('antigravity',{...opts,send:async()=>text}))
  assert.equal(saved,0)
})
