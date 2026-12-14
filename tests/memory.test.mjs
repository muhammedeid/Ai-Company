import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { select } from '../packages/memory/select.mjs'

const file = new URL('./fixtures/memory.json', import.meta.url)
const { records, cases } = JSON.parse(readFileSync(file, 'utf8'))
const [policy, project, employee, task] = records
const { query } = cases[0]

for (const { name, query, expected } of cases) {
  test(name, () => {
    assert.deepEqual(select(records, query), expected)
    assert.deepEqual(select([...records].reverse(), query), expected)
  })
}

test('ignore incomplete scopes, extra fields and inactive lessons', () => {
  const rows = [
    { ...employee, role: undefined }, { ...task, project: undefined },
    { ...task, scope: 'unknown' }, { ...task, scope: 'employee' },
    { ...task, approved: 'yes' }, { ...task, rawChat: 'excluded' },
    { ...task, summary: 'two\nlines' }, { ...task, priority: NaN },
    ...['2026-02-30', '2026-05-01'].map(approvedOn => ({
      ...project, correction: { ...project.correction, approvedOn }
    }))
  ]
  assert.deepEqual(select([policy, ...rows], query), { summary: policy.summary, omitted: 0 })
})

test('reject malformed requests and missing or oversized constraints', () => {
  for (const patch of [{ asOf: '2026-02-30' }, { role: '' }, { task: null },
    { maxChars: Infinity }, { maxChars: -1 }, { maxChars: 0.5 }, { extra: true }]) {
    assert.throws(() => select(records, { ...query, ...patch }), TypeError)
  }
  assert.throws(() => select([project], query))
  assert.throws(() => select([{ ...policy, project: 'river' }], query))
  assert.throws(() => select(records, { ...query, maxChars: 1 }), RangeError)
})

test('policy first, then ASCII ties, stop at first overflow', () => {
  const a = { ...task, id: 'A', priority: 101, summary: 'A'.repeat(5000) }
  const b = { ...a, id: 'B', summary: 'B' }
  assert.deepEqual(select([b, policy, a], query), { summary: policy.summary, omitted: 2 })
  assert.throws(() => select([policy, b, b], query))
})
