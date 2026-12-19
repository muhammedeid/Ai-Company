import assert from 'node:assert/strict'
import test from 'node:test'
import {createGateway} from '../apps/api/src/provider-gateway.mjs'

const base={role:'qa-engineer',provider:'sonnet',prompt:'private fixture',consent:true,recheck:()=>{}}
const empty={attempts:0,active:0,failures:0,meanMs:null}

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
