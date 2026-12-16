import test from 'node:test'
import assert from 'node:assert/strict'
import {retry,analyze} from '../scripts/ci-recovery.mjs'
import {gate,migrationPaths} from '../apps/api/src/sql-evidence.mjs'
import {reviewPrompt} from '../apps/api/src/reviews.mjs'

test('bound local attempts and reject repeated unchanged output',()=>{
  const [up]=migrationPaths
  const files=Object.fromEntries(migrationPaths.map(k=>[k,'-- draft']))
  files['db/001.sql']='CREATE TABLE dbo.Notification (State INT);'
  let n=0
  const fix=()=>({...files,[up]:'CREATE TABLE dbo.Notification (x INT); -- '+ ++n})
  assert.throws(()=>retry(files,0,2,fix),/limit/)
  assert.equal(n,2)
  assert.throws(()=>retry(files,2,2,fix),/limit/)
  assert.equal(n,2)
  assert.throws(()=>retry(files,0,2,x=>x),/progress/)
  assert.equal(retry(files,1,2,()=>({...files,[up]:'-- revised'})).used,2)
  assert.equal(analyze(files,"Column name 'Status' does not exist").owner,'database-engineer')
  assert.equal(analyze(files,'LocalDB unavailable').owner,'devops-engineer')
})

test('review gets entire parent or stops before sending',()=>{
  const task={owner:'database-engineer',title:'Migration',after:['T020']}
  const prompt=p=>reviewPrompt({owner:'software-architect'},task,{},'migration',[p],[])
  const full='a'.repeat(10000)+'END_OF_SCHEMA'
  assert.ok(prompt(full).endsWith(full))
  assert.throws(()=>prompt('x'.repeat(48000)),/limit/)
  assert.equal(gate('monitor',{owner:task.owner,files:[{path:migrationPaths[0]}]})?.status,'missing')
})
