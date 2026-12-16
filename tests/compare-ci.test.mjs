import test from 'node:test'
import assert from 'node:assert/strict'
import {grade,preview,comparisonPrompt} from '../scripts/compare-ci.mjs'

test('strict scoring distinguishes a malformed reply from wrong labels',()=>{
  const answers=['backend-compile','frontend-compile','build-infrastructure','sql-schema','integration-test']
  assert.deepEqual(grade(JSON.stringify(answers)),{valid:true,correct:5,total:5})
  assert.equal(grade(JSON.stringify(answers.toReversed())).correct,1)
  for(const raw of ['not json','{}','[]',JSON.stringify([...answers,'extra']),JSON.stringify(answers.with(1,'unknown'))])
    assert.deepEqual(grade(raw),{valid:false})
})
test('DevOps routing holds an unavailable sensitive route',()=>{
  assert.equal(preview(['instinct'],true).hold,'provider')
  assert.deepEqual(preview(['instinct','sonnet'],true),{tier:'sensitive',provider:'sonnet',hold:''})
})

test('shuffled benchmark uses an independent expected order',()=>{
  const reply=['build-infrastructure','integration-test','backend-compile','sql-schema','frontend-compile']
  assert.equal(grade(JSON.stringify(reply),comparisonPrompt).correct,5)
  assert.equal(grade(JSON.stringify(reply)).correct,1)
  assert.throws(()=>grade('[]','unknown'))
})
