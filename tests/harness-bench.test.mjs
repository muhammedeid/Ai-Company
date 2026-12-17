import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtures,grade,containerArgs,offlineControls} from '../scripts/harness-bench.mjs'

test('offline control checks run without a Docker daemon or candidate code',()=>{
  assert.deepEqual(offlineControls(),{reference:67,empty:33,reversed:0,extraFields:0})
})

test('benchmark rejects missing cases, extra fields and mixed log reordering',()=>{
  const rows=fixtures()
  const expected=rows.map(r=>r.expected)
  assert.equal(grade(expected).passed,67)
  assert.equal(grade(rows.map(()=>[])).passed,33)
  assert.throws(()=>grade(expected.slice(1)))
  const leaked=rows.map(r=>r.expected.map(x=>({...x,raw:r.input})))
  assert.equal(grade(leaked).groups.privacy.passed,0)
  assert.equal(grade(expected.map(a=>[...a].reverse())).groups.order.passed,0)
  assert.equal(grade(expected.map(a=>a.map(x=>({...x,line:x.line-1})))).groups.lines.passed,6)
})

test('benchmark uses the isolation probe settings and sends no candidate or answers in arguments',()=>{
  const args=containerArgs('sha256:'+'a'.repeat(64),'office-probe-'+'a'.repeat(36))
  for(const option of ['--network=none','--interactive','--read-only','--pull=never','--user=65534:65534','--cap-drop=ALL','--security-opt=no-new-privileges'])assert.ok(args.includes(option))
  assert.equal(args.at(-2),'-e')
  assert.ok(!args.some(a=>/^(--mount|--volume|-v|--env|--privileged|--device)/.test(a)))
  assert.ok(!args.join(' ').includes('NETSDK1045'))
  assert.throws(()=>containerArgs('node:latest','office-probe-'+'a'.repeat(36)))
})
