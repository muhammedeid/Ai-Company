import test from 'node:test'
import assert from 'node:assert/strict'
import {observeClaude} from '../apps/api/src/claude.mjs'

test('Claude diagnostics classify results without exposing prompts, errors or account fields',async()=>{
  const secret='synthetic-private-detail'
  const ok={type:'result',subtype:'success',is_error:false,result:secret}
  for(const [args,value,reason] of [
    [['auth','status'],{loggedIn:false},'signed-out'],
    [['auth','status'],{loggedIn:true,authMethod:secret},'other-auth'],
    [['-p'],{...ok,is_error:true},'unsuccessful-result'],
    [['-p'],{...ok,result:' '},'empty-result'],
    [['-p'],{...ok,result:'x'.repeat(8001)},'result-too-long'],
    [['-p'],{...ok,result:'x'.repeat(8000)},'ok']
  ]){
    const events=[]
    const run=observeClaude((...args)=>events.push(args),async()=>value)
    assert.equal(await run(secret,args,{},secret),value)
    assert.deepEqual(events,[[args.includes('auth')?'login':'request',reason]])
  }
  const events=[]
  const run=observeClaude((...args)=>events.push(args),async()=>{throw Error(secret)})
  await assert.rejects(run(secret,['-p'],{},secret))
  assert.deepEqual(events,[['request','unavailable']])
})
