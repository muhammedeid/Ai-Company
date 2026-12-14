import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const file = new URL('./fixtures/memory.json', import.meta.url)
const { records, cases } = JSON.parse(readFileSync(file, 'utf8'))

test('synthetic correction has separate deletion approval', () => {
  const record = records.find(row => row.id === 'P1')
  assert.equal(record.project, 'orchard')
  assert.equal(record.scope, 'project')
  assert.equal(record.approved, true)
  const c = record.correction
  assert.ok(c.source && c.approvedBy && c.approvedOn < c.expiresOn)
  assert.equal(c.deleteApproval, 'pending')
})

const examples = {
  full: ['C1', 'P1', 'E1', 'T1'],
  'second project': ['C1', 'P2'],
  'other role': ['C1', 'P1'],
  'other task': ['C1', 'P1', 'E1'],
  budget: ['C1', 'P1'],
  expiry: ['C1', 'E1', 'T1']
}

for (const [name, ids] of Object.entries(examples)) {
  test(name, () => {
    const { query, expected } = cases.find(row => row.name === name)
    const lines = ids.map(id => {
      const row = records.find(item => item.id === id)
      assert.equal(row.approved, true)
      for (const key of ['project', 'role', 'task']) {
        if (key in row) assert.equal(row[key], query[key])
      }
      if (row.correction) assert.ok(query.asOf < row.correction.expiresOn)
      return row.summary
    })
    assert.deepEqual(expected, {
      summary: lines.join('\n'),
      omitted: name === 'budget' ? 2 : 0
    })
    assert.ok(expected.summary.length <= query.maxChars)
    assert.doesNotMatch(expected.summary, /password|token|secret|raw chat|session|fixture-owner/i)
  })
}
