import test from 'node:test'
import assert from 'node:assert/strict'
import { json, line, read, slug } from '../scripts/common.mjs'

const { ownerReads, ownerActions, failures } = json('tests/fixtures/api.json')
const spec = read('docs/API.md')

test('owner snapshot exposes only public profile fields and current statuses', () => {
  assert.deepEqual(Object.keys(ownerReads).sort(),
    ['GET /approvals','GET /board','GET /company','GET /employees','GET /events'])
  for (const route of Object.keys(ownerReads)) assert.ok(spec.includes(route))
  for (const person of ownerReads['GET /employees'].employees)
    assert.deepEqual(Object.keys(person).sort(), ['id','manager','role','skill'])
  assert.deepEqual(ownerReads['GET /approvals'], { available:false, approvals:[] })
  assert.deepEqual(ownerReads['GET /events'].events,
    ownerReads['GET /board'].tasks.map(({id,status}) => ({id,status})))
})

test('only preview skips revision checks and its draft matches create', () => {
  assert.deepEqual(ownerActions.map(a => [a.route,a.revision,a.status,a.field]), [
    ['PATCH /company','company',200,'name'],
    ['POST /preview',null,200,'plan'],
    ['POST /projects','board',201,'plan'],
    ['PATCH /tasks/T001','board',200,'task']
  ])
  for (const { route, body } of ownerActions) {
    assert.ok(spec.includes(route.replace('T001',':id')))
    assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 4096)
  }
  const [rename,preview,create,claim] = ownerActions.map(a => a.body)
  assert.deepEqual(rename, { name:line(rename.name,'Name',80) })
  assert.deepEqual(preview, create)
  assert.deepEqual(create, { project:slug(create.project), template:'api', brief:line(create.brief,'Brief',600) })
  assert.deepEqual(claim, { status:'doing' })
})

test('authentication, revision and lock failures have stable error envelopes', () => {
  const expected = [
    ['missing bearer',401,'unauthorized'], ['invalid bearer',401,'unauthorized'],
    ['no If-Match',428,'revision_required'], ['old If-Match',412,'stale'],
    ['wildcard',400,'invalid'], ['busy lock',409,'conflict']
  ]
  assert.deepEqual(failures, expected.map(([reason,status,code]) =>
    ({ case:reason, status, body:{error:{code}} })))
  for (const [,status,code] of expected) assert.ok(spec.includes('| ' + status + ' | ' + code))
})
