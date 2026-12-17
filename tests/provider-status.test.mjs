import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {buildApi} from '../apps/api/src/server.mjs'

test('only explicit authenticated provider checks probe the host and never send prompts',async t=>{
  const old={...process.env}
  t.after(()=>{process.env=old})
  delete process.env.AI_COMPANY_ENABLE_AGY
  delete process.env.AI_COMPANY_ENABLE_CLAUDE
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  const token=randomBytes(32).toString('hex')
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const calls=[]
  let signal,release
  const started=new Promise(resolve=>{signal=resolve})
  const pause=new Promise(resolve=>{release=resolve})
  let fail=false
  const api=buildApi({token,transport:async(url,options)=>{
    calls.push([url,options.method])
    signal()
    await pause
    if(fail)throw Error('Private diagnostic detail')
    return Response.json(url.endsWith('/health')?{status:'ok'}:{data:[{id:'instinct'}]})
  }})
  t.after(()=>api.close())
  const probe=(payload={},auth=headers)=>api.inject({url:'/v1/providers/check',method:'POST',headers:auth,payload})
  assert.equal((await probe({},{host:headers.host})).statusCode,401)
  assert.equal((await probe({extra:true})).statusCode,400)
  const initial=await api.inject({url:'/v1/providers',headers})
  assert.equal(initial.statusCode,200)
  assert.equal((await api.inject({url:'/v1/providers',headers:{host:headers.host}})).statusCode,401)
  const history=initial.json().history
  assert.equal(history.length,8)
  assert.equal(new Set(history.map(r=>r.probe+'/'+r.model)).size,8)
  for(const row of history){
    assert.deepEqual(Object.keys(row).sort(),['model','ms','passed','probe','run','total'])
    assert.ok(row.ms>0&&row.total>0&&row.passed<=row.total)
    assert.equal(row.run,row.probe==='implementation'?'50160472479':null)
  }
  assert.ok(initial.json().providers.every(p=>p.status==='unchecked'))
  assert.equal(calls.length,0)
  const pending=probe().then(r=>r)
  await started
  try{assert.equal((await probe()).statusCode,409)}finally{release()}
  const response=await pending
  assert.deepEqual(response.json().history,history)
  assert.deepEqual(response.json().providers.map(p=>p.status),['disabled','selectable','disabled'])
  assert.deepEqual(calls,[['http://127.0.0.1:8000/health','GET'],['http://127.0.0.1:8000/v1/models','GET']])
  fail=true
  const error=await probe()
  assert.equal(error.statusCode,200)
  assert.doesNotMatch(error.body,/Private diagnostic detail/)
  assert.notEqual(error.json().providers[1].status,'selectable')
})
