import test from 'node:test'
import assert from 'node:assert/strict'
import {gradeRetry,runChallenge,prompt} from '../scripts/compare-retry.mjs'

const good='!cancelled && attempts < 3 && (timeout || status === 429 || (status >= 500 && status <= 599))'
test('CI retry gate checks both flags, attempt limits and status boundaries',()=>{
  assert.deepEqual(gradeRetry(good),{valid:true,correct:8016,total:8016,missed:0,unwanted:0,nonBoolean:0})
  assert.equal(gradeRetry('true').unwanted,6812)
  assert.equal(gradeRetry('false').missed,1204)
  assert.equal(gradeRetry('1').nonBoolean,8016)
  assert.equal(gradeRetry(good.replace('status >= 500','status !== 502 && status >= 500')).missed,2)
  for(const mutant of [good.replace('< 3','<= 3'),good.replace('>= 500','> 500'),
    good.replace('<= 599','< 599'),good.replace('!cancelled','true'),
    good.replace('timeout','false'),good.replace('429','428'),good+' || timeout']){
    const result=gradeRetry(mutant)
    assert.ok(result.valid&&result.correct<8016)
  }
})
test('rejects unsupported code even inside an unreachable branch',()=>{
  for(const text of ['','true || foo()','status = 500','status == 429','status.constructor','true;false',
    'true\nfalse','status <','true || unknown','1'.repeat(513),'true || (status & 1)','true || 010']){
    assert.deepEqual(gradeRetry(text),{valid:false})
  }
})
test('each route needs consent, displays the task and logs only scores',async()=>{
  const logs=[]
  let count=0
  const route={name:'fake',check:()=> 'signed-in',send:()=>{count++;return good}}
  const answers=['SEND','']
  await runChallenge([route,route,route],()=>answers.shift(),(...args)=>logs.push(...args))
  assert.equal(count,1)
  assert.equal(logs.filter(line=>line===prompt).length,2)
  assert.ok(logs.some(line=>String(line).startsWith('8016/8016'))&&!logs.includes(good))
})
test('a failed check or request stops without fallback or retry',async()=>{
  let calls=0
  const route={name:'fake',send:()=>{calls++;throw Error()}}
  await assert.rejects(runChallenge([{...route,check:()=> 'signed-out'},route],()=> 'SEND',()=>{}))
  assert.equal(calls,0)
  await assert.rejects(runChallenge([route,route],()=> 'SEND',()=>{}))
  assert.equal(calls,1)
})
