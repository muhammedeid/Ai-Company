import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('project and task text reject key-shaped values, and a held lock is labelled as temporary', async t => {
  const root = mkdtempSync(path('credential-check-'))
  let api
  t.after(async () => { try { await api?.close() } finally { rmSync(root, { recursive:true, force:true }) } })
  for (const item of ['apps/api/src','scripts','office/agents','office/skills','office/templates','office/routing.json','office/company.json']) {
    cpSync(path(item), join(root, item), { recursive:true })
  }
  mkdirSync(join(root, 'office/board'), { recursive:true })
  const seed = join(root, 'office/board/tasks.json')
  writeFileSync(seed, JSON.stringify({ version:1, projects:[{ id:'demo', brief:'Demo' }],
    tasks:[{ id:'T001', project:'demo', owner:'cto', title:'Check', after:[], status:'todo' }] }))
  const { buildApi } = await import(pathToFileURL(join(root, 'apps/api/src/server.mjs')).href)
  const token = 'a'.repeat(64)
  api = buildApi({ token })
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  async function send(method, url, payload) {
    const board = await api.inject({ url:'/v1/board', headers })
    return api.inject({ method, url, payload, headers:{ ...headers, 'if-match':board.headers.etag } })
  }
  const secret = 'use ghp_' + 'A1b2'.repeat(9)
  const before = readFileSync(seed, 'utf8')
  const project = { action:'create', name:'Leak', brief:secret, repo:'' }
  for (const [method, url, body] of [
    ['POST','/v1/workspace/leak',project],
    ['POST','/v1/workspace/demo',{ action:'assign', title:secret, owner:'cto' }],
    ['POST','/v1/preview',{ project:'leak', template:'api', brief:secret }],
    ['POST','/v1/projects',{ project:'leak', template:'api', brief:secret }],
    ['PATCH','/v1/tasks/T001',{ status:'waiting', note:secret }],
    ['POST','/v1/activity',{ kind:'note', taskId:'T001', text:secret }]
  ]) assert.equal((await send(method, url, body)).statusCode, 400, url)
  assert.equal(readFileSync(seed, 'utf8'), before)
  assert.equal((await send('POST','/v1/workspace/safe',{ ...project, brief:'Prepare a risk-assessment workflow' })).statusCode, 200)

  const lock = seed + '.lock'
  const change = { status:'waiting', note:'Hold' }
  writeFileSync(lock, JSON.stringify({ pid:process.ppid, thread:0, host:hostname() }))
  const held = await send('PATCH','/v1/tasks/T001',change)
  assert.equal(held.statusCode, 409)
  assert.equal(held.headers['retry-after'], '1')
  rmSync(lock)
  const saved = await send('PATCH','/v1/tasks/T001',change)
  assert.equal(saved.statusCode, 200)
  assert.equal((await send('PATCH','/v1/tasks/T999',change)).headers['retry-after'], undefined)
})
