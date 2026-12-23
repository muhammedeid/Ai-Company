import test from 'node:test'
import assert from 'node:assert/strict'
import { missing } from '../apps/web/src/planner/connection.mjs'

const rows = (claude, instinct, google) => [
  { id:'claude', enabled:claude, models:claude ? ['sonnet','haiku','opus'] : [] },
  { id:'instinct', enabled:instinct, models:instinct ? ['instinct'] : [] },
  { id:'antigravity', enabled:google, models:google ? ['agy:gemini-4-hydrogen-medium'] : [] }
]
const plan = [
  { route:'claude-standard', modelId:'sonnet' },
  { route:'instinct', modelId:'instinct' },
  { route:'google-fast', modelId:'Gemini 4 Hydrogen' }
]

test('names planned tasks whose AI is not connected', () => {
  const found = missing(plan, rows(true,false,false))
  assert.deepEqual(found.map(x => [x.index,x.name,x.connected]), [[1,'Instinct',false],[2,'Antigravity',false]])
  assert.ok(found.every(x => x.fix.route === 'claude-standard' && x.fix.modelId === 'sonnet'))
  assert.equal(missing(plan, rows(false,false,false)).length, 3)
  assert.ok(missing(plan, rows(false,false,false)).every(x => x.fix === null))
})

test('keeps the provider when only its model name differs', () => {
  const [found, ...rest] = missing(plan, rows(true,true,true))
  assert.equal(rest.length, 0)
  assert.deepEqual(found, { index:2, name:'Antigravity', connected:true,
    fix:{ route:'google-fast', modelId:'gemini-4-hydrogen-medium' } })
  assert.deepEqual(missing([{ ...plan[2], ...found.fix }], rows(true,true,true)), [])
})

test('never proposes the shared bot as a replacement', () => {
  for (const { fix } of missing(plan, rows(false,true,false))) assert.equal(fix, null)
  assert.ok(missing(plan, rows(false,true,true)).every(x => x.fix.route === 'google-fast'))
})

test('ignores unfinished tasks and accepts default models', () => {
  assert.deepEqual(missing([{ route:'', modelId:'' }, { route:'claude-opus', modelId:'' }, { route:'instinct', modelId:'' }], rows(true,true,false)), [])
})
