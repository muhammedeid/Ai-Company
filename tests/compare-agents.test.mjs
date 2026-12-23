import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {agents,capture,defects,gradeReview,tasks} from '../scripts/compare-agents.mjs'

test('review grading counts each defect once and reports false alarms',()=>{
  const all=defects.map(d=>({line:d.lines[0],problem:'x'}))
  assert.deepEqual(gradeReview(JSON.stringify(all)),{found:5,total:5,missed:[],falseAlarms:[]})
  assert.deepEqual(gradeReview('```json\n'+JSON.stringify([...all.slice(0,2),{line:8,problem:'again'},{line:3,problem:'style'}])+'\n```'),
    {found:2,total:5,missed:defects.slice(2).map(d=>d.id),falseAlarms:[{line:3,problem:'style'}]})
  assert.equal(gradeReview('[]').found,0)
  assert.throws(()=>gradeReview('no defects'))
  assert.throws(()=>gradeReview('[{"line":"8"}]'))
})
test('the prompt never reveals the answers',()=>{
  for(const d of defects)assert.ok(!tasks.review.includes(d.id))
  assert.deepEqual(Object.keys(agents),['claude','antigravity'])
})
test('one attempt per agent and task, also after a failure',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'compare-'))
  let calls=0
  const make=async()=>({ready:async()=>true,send:async prompt=>{calls++;assert.equal(prompt,tasks.page);throw Error('provider')}})
  await assert.rejects(capture('claude','page',folder,make),/provider/)
  await assert.rejects(capture('claude','page',folder,make),/Already attempted/)
  assert.equal(calls,1)
  assert.equal(JSON.parse(readFileSync(join(folder,'claude-page.json'),'utf8')).state,'sent')
  await assert.rejects(capture('claude','page',folder+'/b',async()=>({ready:async()=>false})),/Login/)
  await assert.rejects(capture('freehand','page',folder,make),/Unknown/)
})
