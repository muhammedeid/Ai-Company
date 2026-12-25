import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = JSON.parse(readFileSync(new URL('fixtures/api.json', import.meta.url), 'utf8'))
const tag = data => '"' + createHash('sha256').update(JSON.stringify(data)).digest('hex') + '"'

test('local owner API and CLI share one isolated JSON store', async t => {
  const dir = mkdtempSync(join(root, 'api test-'))
  const path = rel => join(dir, rel)
  let api
  t.after(async () => {
    try { await api?.close() } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  for (const rel of ['apps/api/src', 'office/routing.json',
    'office/agents', 'office/skills', 'office/templates',
    ...['common','team','workflow','board','company','ci-diagnostics','backup','delivery-gate/steps','delivery-gate/source'].map(name => 'scripts/' + name + '.mjs')]) {
    cpSync(join(root, rel), path(rel), {
      recursive: true, filter: src => !/[\\/]node_modules$/.test(src)
    })
  }
  const reads = fixture.ownerReads
  const board = structuredClone(reads['GET /board'])
  board.tasks[0].owner = 'backend-developer'
  const company = { ...reads['GET /company'], maxConcurrentTasks: 2,
    automaticProviderCalls: false, extraSpendLimit: 0 }
  mkdirSync(path('office/board'))
  const boardFile = path('office/board/tasks.json')
  writeFileSync(boardFile, JSON.stringify({ version: 1, ...board }))
  writeFileSync(path('office/company.json'), JSON.stringify(company))
  const cli = (script, ...args) => execFileSync(process.execPath, ['scripts/' + script + '.mjs', ...args],
    { cwd: dir, encoding: 'utf8', env: {} }).trim().replaceAll('\r\n', '\n')

  const { buildApi } = await import(pathToFileURL(path('apps/api/src/server.mjs')).href)
  assert.throws(() => buildApi({}))
  const token = randomBytes(32).toString('hex')
  api = buildApi({ token })
  const host = '127.0.0.1:4317'
  const auth = { host, authorization: 'Bearer ' + token }
  async function request(route, status, payload, revision, headers = auth, code) {
    const [method, endpoint] = route.split(' ')
    const result = await api.inject({ method, url: '/v1' + endpoint, payload,
      headers: { ...headers, ...(revision ? { 'if-match': revision } : {}) } })
    assert.equal(result.statusCode, status, route)
    if (code) assert.deepEqual(result.json(), { error: { code } })
    return result
  }
  const get = endpoint => request('GET /' + endpoint, 200)
  const [rename, preview, create, claim] = fixture.ownerActions
  await request('PATCH /tasks/%ZZ', 401, claim.body, null, { host }, 'unauthorized')
  await request('PATCH /tasks/%ZZ', 400, claim.body, null, auth, 'invalid')
  await request(claim.route, 401, claim.body, null, { host }, 'unauthorized')
  await request('GET /board', 401, undefined, null,
    { host, authorization: 'Bearer ' + randomBytes(32).toString('hex') }, 'unauthorized')
  for (const bad of [{ host: 'example.invalid' }, { origin: 'https://example.invalid' }]) {
    await request('GET /board', 403, undefined, null, { ...auth, ...bad }, 'forbidden')
  }
  await request('GET /board?extra=1', 400, undefined, null, auth, 'invalid')
  const initial = await get('company')
  assert.deepEqual(initial.json(), reads['GET /company'])
  const revision = initial.headers.etag
  assert.equal(revision, tag(company))
  await request(rename.route, 428, rename.body, null, auth, 'revision_required')
  for (const bad of ['*', 'W/' + revision, revision + ', ' + revision]) {
    await request(rename.route, 400, rename.body, bad, auth, 'invalid')
  }
  for (const body of [{ name: 1 }, { name: 'A', extra: true }, { name: 'A\nB' },
    { name: ' '.repeat(80) + 'A' }]) {
    await request(rename.route, 400, body, revision, auth, 'invalid')
  }
  await request(rename.route, 415, 'plain', revision, { ...auth, 'content-type': 'text/plain' }, 'media_type')
  await request(rename.route, 413, { name: 'A'.repeat(4097) }, revision, auth, 'too_large')
  assert.equal(cli('company', 'name'), company.name)
  cli('company', 'name', 'Delta')
  await request(rename.route, 412, rename.body, revision, auth, 'stale')
  const fresh = await get('company')
  assert.equal(fresh.json().name, 'Delta')
  const renamed = await request(rename.route, 200, rename.body, fresh.headers.etag,
    { ...auth, origin: 'http://' + host })
  assert.equal(renamed.headers.etag, tag({ ...company, ...rename.body }))
  assert.equal(cli('company', 'name'), rename.body.name)

  assert.deepEqual((await get('approvals')).json(), reads['GET /approvals'])
  assert.deepEqual((await get('events')).json(), reads['GET /events'])
  const employees = cli('company', 'team').split('\n').map(line => {
    const [id, role, manager, , skill] = line.split(' | ')
    return { id, role, manager, skill }
  })
  assert.deepEqual((await get('employees')).json(), { employees })
  const snapshot = await get('board')
  assert.deepEqual(snapshot.json(), board)
  const first = snapshot.headers.etag
  assert.equal(first, tag({ version: 1, ...board }))
  const { project, template, brief } = preview.body
  const plan = cli('board', 'preview', project, template, brief)
  assert.deepEqual((await request(preview.route, 200, preview.body)).json(), { plan })
  const lock = boardFile + '.lock'
  writeFileSync(lock, '', { flag: 'wx' })
  await request(claim.route, 409, claim.body, first, auth, 'conflict')
  unlinkSync(lock)
  assert.equal((await get('board')).headers.etag, first)
  const claimed = await request(claim.route, 200, claim.body, first)
  assert.deepEqual(claimed.json(), { task: { ...board.tasks[0], status: 'doing' } })
  assert.equal(claimed.headers.etag, (await get('board')).headers.etag)
  assert.match(cli('board', 'list'), /T001 \| atlas \| doing/)
  await request(create.route, 412, create.body, first, auth, 'stale')
  cli('board', 'done', 'T001', 'Verified locally')
  await request(create.route, 412, create.body, claimed.headers.etag, auth, 'stale')
  assert.deepEqual((await get('events')).json(), { events: [{ id: 'T001', status: 'done' }] })
  const created = await request(create.route, 201, create.body, (await get('board')).headers.etag)
  assert.deepEqual(created.json(), { plan })
  assert.equal(cli('board', 'list', project), plan)
  assert.equal(created.headers.etag, (await get('board')).headers.etag)
  await request(create.route, 409, create.body, created.headers.etag, auth, 'conflict')
})
