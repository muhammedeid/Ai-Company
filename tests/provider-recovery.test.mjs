import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {agyHold,agyProvider,refreshAgy} from '../apps/api/src/antigravity.mjs'
import {buildApi} from '../apps/api/src/server.mjs'

function setup(t){
  const old=process.env
  process.env={...old,AI_COMPANY_ENABLE_AGY:'1',AI_COMPANY_ENABLE_CLAUDE:'1',
    AI_COMPANY_ENABLE_INSTINCT:'1',AI_COMPANY_AGY_PATH:'relative-invalid',AI_COMPANY_AGY_MODEL:'test'}
  delete process.env.AI_COMPANY_AGY_HOLD
  t.after(()=>{process.env=old})
}

test('a failed check pauses only Antigravity until a matching login succeeds',async t=>{
  setup(t)
  const probe=fn=>refreshAgy(fn,()=> 'agy:test',()=> 'fake')
  assert.equal(await probe(async()=> 'signed-out'),'signed-out')
  assert.equal(agyHold(),'signed-out')
  assert.equal(agyProvider(),null)
  assert.equal(await probe(async()=>{throw Error('private')}),'login-or-cli-check-failed')
  assert.equal(process.env.AI_COMPANY_ENABLE_CLAUDE,'1')
  assert.equal(process.env.AI_COMPANY_ENABLE_INSTINCT,'1')
  let generation=0
  assert.equal(await refreshAgy(async()=> 'signed-in',()=>String(++generation),()=> 'fake'),'login-or-cli-check-failed')
  assert.equal(await probe(async()=> 'signed-in'),'signed-in')
  assert.equal(agyHold(),'')
})

test('only authenticated explicit recovery of a paused route is allowed',async t=>{
  setup(t)
  const token=randomBytes(32).toString('hex')
  const host='127.0.0.1:4317'
  const headers={host,authorization:'Bearer '+token}
  let calls=0
  const api=buildApi({token,transport:async()=>{calls++;throw Error('unexpected transport')}})
  t.after(()=>api.close())
  const post=(payload,auth=headers)=>api.inject({url:'/v1/providers/check',method:'POST',headers:auth,payload})
  const action={reconnect:'antigravity'}
  assert.equal((await post(action)).statusCode,409)
  assert.equal(await refreshAgy(),'missing')
  assert.equal((await post(action,{host})).statusCode,401)
  assert.equal((await post({reconnect:'claude'})).statusCode,400)
  for(const res of [await api.inject({url:'/v1/providers',headers}),await post(action)]){
    assert.equal(res.statusCode,200)
    const rows=res.json().providers
    const agy=rows.find(row=>row.id==='antigravity')
    assert.equal(agy.pausedReason,'missing')
    assert.equal(agy.enabled,false)
    assert.deepEqual(agy.models,[])
    assert.equal(rows.find(row=>row.id==='instinct').enabled,true)
  }
  process.env.AI_COMPANY_ENABLE_AGY='0'
  assert.equal((await post(action)).statusCode,409)
  assert.equal(calls,0)
})
