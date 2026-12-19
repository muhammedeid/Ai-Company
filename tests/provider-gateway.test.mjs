import assert from 'node:assert/strict'
import test from 'node:test'
import {createGateway} from '../apps/api/src/provider-gateway.mjs'

const base={role:'qa-engineer',provider:'sonnet',prompt:'private fixture',consent:true,recheck:()=>{}}
const empty={attempts:0,active:0,failures:0,meanMs:null}

test('cooldown admits one approved recovery and ignores late results',async()=>{
  let now=0,late,release,count=0
  const g=createGateway({
    claude:()=>{
      if(++count===1)return new Promise(resolve=>late=resolve)
      if(count===5)return new Promise(resolve=>release=resolve)
      throw Error('offline')
    },
    instinct:()=> 'ok'
  },()=>now)
  const old=g.request(base)
  for(let i=0;i<3;i++)await assert.rejects(g.request(base),/offline/)
  late('late')
  await old
  assert.equal(g.isPaused('opus'),true)
  assert.equal(g.isPaused('saved'),false)
  assert.equal(await g.request({...base,provider:'instinct'}),'ok')
  now=59999
  await assert.rejects(g.request(base),/cooldown/)
  assert.deepEqual(g.circuit('claude'),{state:'paused',retryMs:1})
  now++
  await assert.rejects(g.request({...base,consent:false}))
  assert.equal(g.circuit('claude').state,'ready')
  assert.equal(count,4)
  const recovery=g.request(base)
  assert.equal(g.circuit('claude').state,'probing')
  await assert.rejects(g.request({...base,provider:'haiku'}),/cooldown/)
  release('ok')
  await recovery
  assert.equal(g.snapshot('claude').attempts,5)
  assert.equal(g.circuit('claude').state,'closed')
  await assert.rejects(g.request(base),/offline/)
  assert.equal(g.isPaused('sonnet'),false)
})

test('failed recovery pauses again and stale approvals do not trip the circuit',async()=>{
  let now=0
  const g=createGateway({antigravity:({recheck})=>{recheck();throw Error('offline')}},()=>now)
  const req={...base,provider:'agy:demo'}
  for(let i=0;i<3;i++){
    let checked=false
    await assert.rejects(g.request({...req,recheck(){if(checked)throw Error('stale');checked=true}}),/stale/)
  }
  assert.equal(g.isPaused(req.provider),false)
  for(let i=0;i<3;i++)await assert.rejects(g.request(req),/offline/)
  now=60000
  await assert.rejects(g.request(req),/offline/)
  assert.deepEqual(g.circuit('antigravity'),{state:'paused',retryMs:60000})
  assert.equal(g.isPaused('agy:other'),true)
})

test('gateway counts admitted adapter calls only and retains no request details',async()=>{
  let now=0
  const adapters={
    claude:()=>{now+=10;return 'private answer'},
    instinct:()=>{now+=40;throw Error('private failure')},
    antigravity:()=>{now+=20;return 'ok'}
  }
  const g=createGateway(adapters,()=>now)
  await assert.rejects(g.request({...base,consent:false}))
  await assert.rejects(g.request({...base,recheck:()=>{throw Error('stale')}}))
  assert.deepEqual(g.snapshot('claude'),empty)
  assert.equal(await g.request(base),'private answer')
  await assert.rejects(g.request({...base,provider:'instinct'}),/private failure/)
  await g.request({...base,provider:'agy:demo'})
  assert.deepEqual(g.snapshot('claude'),{...empty,attempts:1,meanMs:10})
  assert.deepEqual(g.snapshot('instinct'),{...empty,attempts:1,failures:1,meanMs:40})
  assert.deepEqual(g.snapshot('antigravity'),{...empty,attempts:1,meanMs:20})
  assert.deepEqual(createGateway(adapters).snapshot('claude'),empty)
})

test('overlapping attempts report only completed durations and snapshots are detached',async()=>{
  let now=0
  const releases=[]
  const g=createGateway({claude:()=>new Promise(resolve=>releases.push(resolve))},()=>now)
  const first=g.request(base)
  now=10
  const second=g.request(base)
  assert.deepEqual(g.snapshot('claude'),{...empty,attempts:2,active:2})
  now=30
  releases[1]('ok')
  await second
  const mid=g.snapshot('claude')
  assert.deepEqual(mid,{...empty,attempts:2,active:1,meanMs:20})
  mid.failures=9
  now=50
  releases[0]('ok')
  await first
  assert.deepEqual(g.snapshot('claude'),{...empty,attempts:2,meanMs:35})
})
