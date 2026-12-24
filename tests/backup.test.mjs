import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  statSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const windows = process.platform === 'win32'

async function freePort() {
  const server = createServer()
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  await new Promise(done => server.close(done))
  return port
}

// A disposable office with its own copy of the code.
async function office(t, { data = true } = {}) {
  const dir = mkdtempSync(join(root, 'backup test-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  for (const rel of ['apps/api/src', 'scripts', 'office/agents', 'office/skills', 'office/templates',
    'office/routing.json', 'office/company.json']) {
    cpSync(join(root, rel), join(dir, rel), { recursive:true })
  }
  mkdirSync(join(dir, 'office/board'))
  writeFileSync(join(dir, 'office/board/tasks.json'), JSON.stringify({ version:1, projects:[], tasks:[] }))
  const load = rel => import(pathToFileURL(join(dir, rel)).href)
  const put = (rel, value) => {
    mkdirSync(dirname(join(dir, rel)), { recursive:true })
    writeFileSync(join(dir, rel), typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
  }
  const get = rel => readFileSync(join(dir, rel))
  const backup = await load('scripts/backup.mjs')
  const flow = await load('scripts/workflow.mjs')
  if (data) {
    flow.initializeWorkspace()
    flow.charter('shop-api', 'api', 'Catalog API for a small shop', false)
    put('office/memory/private/chat-backend-developer.json', [{ role:'owner', text:'سر خاص' }])
    put('office/memory/private/worker-shop-api.json', { state:'complete', items:[], queue:[], calls:0 })
    put('projects/shop-api/generated/T001-x/notes.md', '# Notes\n')
    put('projects/shop-api/blob.bin', randomBytes(5000))
    put('projects/shop-api/empty.txt', '')
  }
  const port = await freePort()
  const make = () => {
    const file = join(dir, 'office-backup-test.json')
    writeFileSync(file, JSON.stringify(backup.createBackup().backup))
    return file
  }
  return { dir, load, put, get, backup, flow, make, port }
}

const entry = (path, text = 'x') => ({ path, size:Buffer.byteLength(text),
  sha256:createHash('sha256').update(text).digest('hex'), data:Buffer.from(text).toString('base64') })
const wrap = files => ({ format:'ai-office-backup', version:1, createdAt:new Date().toISOString(), files })

// Every file below a folder, for proving that nothing changed.
function tree(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes:true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(item => {
    const child = rel ? rel + '/' + item.name : item.name
    if (item.isDirectory()) return tree(dir, child)
    return [child + ' ' + (item.isFile() ? createHash('sha256').update(readFileSync(join(dir, child))).digest('hex') : 'link')]
  })
}

test('round trip into an empty office keeps every byte', async t => {
  const source = await office(t)
  const file = source.make()
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  const target = await office(t, { data:false })
  const before = tree(target.dir)
  const preview = await target.backup.restore(file, { port:target.port })
  assert.deepEqual(tree(target.dir), before, 'dry run writes nothing')
  assert.equal(preview.running, false)
  assert.ok(preview.add.includes('office/memory/private/board.json'))
  assert.deepEqual(preview.replace, [])
  const result = await target.backup.restore(file, { apply:true, port:target.port })
  assert.equal(result.tasks, source.flow.board().tasks.length)
  for (const item of saved.files) assert.deepEqual(target.get(item.path), source.get(item.path), item.path)
  assert.ok(result.safety.startsWith('office/backups/pre-restore-'))
  if (!windows) assert.equal(statSync(join(target.dir, result.safety)).mode & 0o777, 0o600)
  assert.equal(target.flow.board().projects.length, result.projects)
  const again = await target.backup.restore(file, { apply:true, port:target.port })
  assert.deepEqual([again.add, again.replace, again.safety], [[], [], ''])
})

test('settings that the office accepts never block a backup', async t => {
  const source = await office(t)
  const { id, maxRetries, ...rest } = JSON.parse(source.get('office/company.json'))
  assert.ok(id && Number.isInteger(maxRetries))
  source.put('office/company.json', rest)
  assert.equal(source.backup.readBackup(source.make()).projects, source.flow.board().projects.length)
})

test('excluded, linked and outside files never enter a backup', async t => {
  const source = await office(t)
  for (const rel of ['office/memory/private/board.json.lock.recovery', 'office/memory/private/a.tmp',
    'projects/shop-api/.env', 'projects/shop-api/.env.local', 'projects/shop-api/old.bak',
    'projects/shop-api/node_modules/m/i.js', 'projects/shop-api/.git/config', 'projects/shop-api/dist/app.js',
    'projects/shop-api/.gitkeep', 'projects/loose.txt', 'office/secret.txt']) source.put(rel, 'no')
  source.put('outside/secret.txt', 'outside')
  if (!windows) {
    symlinkSync(join(source.dir, 'outside'), join(source.dir, 'projects/shop-api/linked-folder'))
    symlinkSync(join(source.dir, 'outside/secret.txt'), join(source.dir, 'projects/shop-api/linked.txt'))
    linkSync(join(source.dir, 'outside/secret.txt'), join(source.dir, 'projects/shop-api/hard.txt'))
  }
  const { backup, skipped } = source.backup.createBackup()
  assert.deepEqual(backup.files.map(f => f.path).sort(), [
    'office/company.json', 'office/memory/private/board.json', 'office/memory/private/chat-backend-developer.json',
    'office/memory/private/worker-shop-api.json', 'projects/shop-api/blob.bin', 'projects/shop-api/empty.txt',
    'projects/shop-api/generated/T001-x/notes.md'])
  if (!windows) {
    assert.equal(skipped.length, 3)
    rmSync(join(source.dir, 'projects'), { recursive:true })
    symlinkSync(join(source.dir, 'outside'), join(source.dir, 'projects'))
    assert.throws(() => source.backup.createBackup(), /symbolic link/)
  }
})

test('damaged and hostile backups are refused before any write', async t => {
  const target = await office(t)
  const { inspect, restore } = target.backup
  const good = wrap([entry('projects/a/file.txt')])
  assert.equal(inspect(good).files, 1)
  const changed = (patch, message) => assert.throws(() => inspect({ ...good, ...patch }), message)
  changed({ version:2 }, /version/)
  changed({ format:'zip' }, /not an Office backup/)
  changed({ extra:1 }, /not an Office backup/)
  changed({ createdAt:'today' }, /date/)
  changed({ files:[{ ...entry('projects/a/f'), sha256:'0'.repeat(64) }] }, /Checksum/)
  changed({ files:[{ ...entry('projects/a/f'), size:2 }] }, /Size/)
  changed({ files:[{ ...entry('projects/a/f'), data:'eB==' }] }, /encoding|Size/)
  changed({ files:[{ ...entry('projects/a/f'), mode:511 }] }, /Invalid file entry/)
  for (const path of ['../x', 'projects/a/../../x', '/etc/passwd', 'C:/x', 'projects/a/C:x', 'projects\\a\\x',
    'projects/a/x\u0001', 'projects/a/CON', 'projects/a/nul.txt', 'projects/a/LPT1.log', 'projects/a/x.', 'projects/a/x ',
    'projects/a//x', 'projects/x', 'office/routing.json', 'office/memory/x.json', 'scripts/common.mjs',
    'projects/a/.git/hooks/pre-commit', 'projects/a/.env', 'office/memory/private/board.json.lock']) {
    changed({ files:[entry(path)] }, /Unsafe or unexpected path/)
  }
  changed({ files:[entry('projects/a/x'), entry('projects/a/x')] }, /Duplicate/)
  changed({ files:[entry('projects/a/x'), entry('projects/a/X')] }, /Duplicate/)
  changed({ files:[entry('projects/a/Docs/x'), entry('projects/a/docs/y')] }, /case/)
  changed({ files:[entry('projects/a/x'), entry('projects/a/x/y')] }, /both a file and a folder/)
  changed({ files:[entry('office/memory/private/board.json', '{"version":1,"projects":[],"tasks":[{}]}')] }, /invalid/)
  changed({ files:[entry('office/memory/private/profiles.json', '{"nobody":{}}')] }, /invalid/)
  const company = JSON.parse(target.get('office/company.json'))
  changed({ files:[entry('office/company.json', JSON.stringify({ ...company, automaticProviderCalls:true }))] }, /invalid/)

  const before = tree(target.dir)
  const file = join(target.dir, '..', 'bad-' + randomBytes(6).toString('hex') + '.tmp')
  t.after(() => rmSync(file, { force:true }))
  writeFileSync(file, JSON.stringify(wrap([entry('projects/a/ok'), { ...entry('projects/a/bad'), sha256:'0'.repeat(64) }])))
  await assert.rejects(restore(file, { apply:true, port:target.port }), /Checksum/)
  writeFileSync(file, JSON.stringify(good).slice(0, 40))
  await assert.rejects(restore(file, { apply:true, port:target.port }), /truncated/)
  assert.deepEqual(tree(target.dir), before)
})

test('restore keeps to real folders and lists files it keeps', async t => {
  const target = await office(t)
  const file = join(target.dir, 'in.json')
  writeFileSync(file, JSON.stringify(wrap([entry('projects/shop-api/blob.bin', 'new'), entry('projects/b/made.txt')])))
  const result = await target.backup.restore(file, { apply:true, port:target.port })
  assert.deepEqual([result.add, result.replace], [['projects/b/made.txt'], ['projects/shop-api/blob.bin']])
  assert.ok(result.kept.includes('office/memory/private/chat-backend-developer.json'))
  assert.ok(existsSync(join(target.dir, 'office/memory/private/chat-backend-developer.json')))
  writeFileSync(file, JSON.stringify(wrap([entry('projects/B/other.txt')])))
  await assert.rejects(target.backup.restore(file, { apply:true, port:target.port }), /differs only by case/)
  if (windows) return
  mkdirSync(join(target.dir, 'elsewhere'))
  symlinkSync(join(target.dir, 'elsewhere'), join(target.dir, 'projects/linked'))
  writeFileSync(file, JSON.stringify(wrap([entry('projects/linked/x.txt')])))
  await assert.rejects(target.backup.restore(file, { apply:true, port:target.port }), /symbolic link/)
  assert.deepEqual(readdirSync(join(target.dir, 'elsewhere')), [])
})

test('a running office or a live lock stops the restore', async t => {
  const target = await office(t)
  const file = target.make()
  const server = createServer()
  await new Promise(done => server.listen(target.port, '127.0.0.1', done))
  const before = tree(target.dir)
  try {
    await assert.rejects(target.backup.restore(file, { apply:true, port:target.port }), /running/)
    assert.equal((await target.backup.restore(file, { port:target.port })).running, true)
  } finally { await new Promise(done => server.close(done)) }
  assert.deepEqual(tree(target.dir), before)
  // A lock without a readable owner counts as live until it is old.
  target.put('office/memory/private/activity.json.lock', '')
  await assert.rejects(target.backup.restore(file, { apply:true, port:target.port }), /lock/)
})

test('a failure midway rolls every change back', async t => {
  const source = await office(t)
  source.put('projects/shop-api/blob.bin', 'from backup')
  source.put('projects/new-one/deep/file.txt', 'added')
  source.flow.addTask('backend-developer', 'Extra task', 'shop-api')
  const file = source.make()
  const target = await office(t)
  const before = tree(target.dir).filter(row => !row.startsWith('office/backups/'))
  let written = 0
  await assert.rejects(target.backup.restore(file, { apply:true, port:target.port, onWrite(rel) {
    if (rel === 'office/memory/private/board.json') throw Object.assign(Error('disk'), { code:'ENOSPC' })
    written++
  } }), /ENOSPC[\s\S]*rolled back/)
  assert.equal(written, 2, 'one added and one replaced file were written before the failure')
  assert.deepEqual(tree(target.dir).filter(row => !row.startsWith('office/backups/')), before)
  assert.equal(existsSync(join(target.dir, 'projects/new-one')), false)
})

test('a restored running journal never calls a provider', async t => {
  const source = await office(t)
  source.put('office/memory/private/worker-shop-api.json', { state:'running', run:'00000000-0000-0000-0000-000000000000',
    calls:1, current:'T001', actor:'', error:'', issues:[], items:[], recovery:[],
    queue:[{ id:'T001', title:'x', provider:'sonnet', owner:'business-analyst', tier:'sensitive' }] })
  const file = source.make()
  const target = await office(t, { data:false })
  await target.backup.restore(file, { apply:true, port:target.port })
  const { buildApi } = await target.load('apps/api/src/server.mjs')
  let calls = 0
  const provider = async () => { calls++; throw Error('unexpected') }
  const token = randomBytes(32).toString('hex')
  const api = buildApi({ token, transport:provider, executeClaude:provider })
  t.after(() => api.close())
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  const status = await api.inject({ url:'/v1/worker/shop-api', headers })
  assert.equal(status.json().state, 'interrupted')
  await new Promise(done => setTimeout(done, 50))
  assert.equal(calls, 0)
  // The first look records that nobody is running it any more. Everything else stays as it was saved.
  const record = office => JSON.parse(office.get('office/memory/private/worker-shop-api.json'))
  assert.deepEqual(record(target), { ...record(source), state:'interrupted' })
})

test('API requires the owner, enforces limits and returns counts only', async t => {
  const target = await office(t)
  const { buildApi } = await target.load('apps/api/src/server.mjs')
  const token = randomBytes(32).toString('hex')
  const api = buildApi({ token })
  t.after(() => api.close())
  const host = '127.0.0.1:4317'
  const headers = { host, authorization:'Bearer ' + token }
  const json = { ...headers, 'content-type':'application/json' }
  assert.equal((await api.inject({ url:'/v1/backup', headers:{ host } })).statusCode, 401)
  const large = 'x'.repeat(10000)
  assert.equal((await api.inject({ method:'POST', url:'/v1/backup/verify', payload:large,
    headers:{ host, 'content-type':'application/json' } })).statusCode, 401)
  const download = await api.inject({ url:'/v1/backup', headers })
  assert.equal(download.statusCode, 200)
  assert.equal(download.headers['cache-control'], 'no-store')
  assert.match(download.headers['content-type'], /^application\/json/)
  assert.ok(download.payload.length > 4096)
  const verify = payload => api.inject({ method:'POST', url:'/v1/backup/verify', payload, headers:json })
  const before = tree(target.dir)
  const result = await verify(download.payload)
  assert.equal(result.statusCode, 200)
  assert.deepEqual(Object.keys(result.json()), ['createdAt', 'files', 'bytes', 'projects', 'tasks'])
  assert.doesNotMatch(result.payload, /projects\/|office\/|shop-api|سر/)
  const hostile = await verify(JSON.stringify(wrap([entry('../private-name')])))
  assert.deepEqual([hostile.statusCode, hostile.json()], [400, { error:{ code:'invalid' } }])
  assert.equal((await verify(download.payload.slice(0, 100))).statusCode, 400)
  // A board rule message must not turn into a conflict or leak through.
  assert.equal((await verify(JSON.stringify(wrap([entry('office/memory/private/board.json', '{}')])))).statusCode, 400)
  assert.equal((await verify(JSON.stringify(wrap(Array.from({ length:2001 }, (_, i) => entry('projects/a/' + i)))))).statusCode, 413)
  // The larger body limit applies to verify only.
  assert.equal((await api.inject({ method:'PATCH', url:'/v1/company', payload:large, headers:json })).statusCode, 413)
  assert.deepEqual(tree(target.dir), before)

  target.put('projects/shop-api/huge.bin', Buffer.alloc(target.backup.API_LIMITS.bytes + 1))
  const over = await api.inject({ url:'/v1/backup', headers })
  assert.deepEqual([over.statusCode, over.json()], [413, { error:{ code:'too_large' } }])
})

test('download is refused while a batch is running', async t => {
  const target = await office(t)
  const { registerBackup } = await target.load('apps/api/src/backup.mjs')
  const routes = {}
  let busy = true
  registerBackup({ get:(url, handler) => routes[url] = handler, post() {} },
    { busy:() => busy, check(ok, statusCode) { if (!ok) throw Object.assign(Error('refused'), { statusCode }) } })
  assert.throws(() => routes['/v1/backup'](), { statusCode:409 })
  // The real server wires the worker state into that hook.
  assert.match(target.get('apps/api/src/server.mjs').toString(), /registerBackup\(app, \{ check, busy:batchBusy \}\)/)
})

test('CLI creates and verifies a private file without overwriting', async t => {
  const source = await office(t)
  const run = (...args) => execFileSync(process.execPath, ['scripts/backup.mjs', ...args],
    { cwd:source.dir, encoding:'utf8', stdio:'pipe' })
  assert.match(run('create'), /Saved \d+ files/)
  const [name] = readdirSync(join(source.dir, 'office/backups'))
  assert.match(name, /^office-backup-\d{4}-\d\d-\d\d\.json$/)
  if (!windows) assert.equal(statSync(join(source.dir, 'office/backups', name)).mode & 0o777, 0o600)
  const before = tree(source.dir)
  assert.match(run('verify', 'office/backups/' + name), /Projects: 1 \(shop-api\)\nTasks: \d+/)
  assert.deepEqual(tree(source.dir), before)
  assert.throws(() => run('create', 'office/backups/' + name), /already exists/)
  assert.throws(() => run('create', 'projects/shop-api/inside.json'), /outside the backed up folders/)
})
