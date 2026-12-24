import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs, { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { path } from '../scripts/common.mjs'

test('private profile preview, approval, synchronization and suspension', async t => {
  const root = mkdtempSync(path('profiles-'))
  let app
  t.after(async () => {
    try { await app?.close() } finally { rmSync(root, { recursive:true, force:true }) }
  })
  for (const file of ['apps/api/src','scripts','office/company.json','office/templates',
    'office/routing.json','office/agents','office/skills']) {
    cpSync(path(file), join(root,file), { recursive:true })
  }
  mkdirSync(join(root,'office/board'))
  writeFileSync(join(root,'office/board/tasks.json'), JSON.stringify({
    version:1, projects:[{ id:'company', brief:'Check profiles' }], tasks:[]
  }))
  const load = file => import(pathToFileURL(join(root,file)).href)
  const { buildApi } = await load('apps/api/src/server.mjs')
  const { team, baseTeam } = await load('scripts/team.mjs')
  const { addTask, setTask, charter } = await load('scripts/workflow.mjs')
  const token = randomBytes(32).toString('hex')
  app = buildApi({ token })
  async function request(status, payload, tag, commit = false) {
    const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
    if (tag) headers['if-match'] = tag
    const res = await app.inject({
      method:commit ? 'PATCH' : payload ? 'POST' : 'GET',
      url:'/v1/profiles' + (payload && !commit ? '/preview' : ''), headers, payload
    })
    assert.equal(res.statusCode,status)
    return res
  }
  const first = await request(200)
  const etag = first.headers.etag
  const { allowed, ...original } = first.json().profiles.find(p => p.id === 'backend-developer')
  const draft = { ...original, name:'Demo', active:false, permissions:[] }
  await request(428,draft)
  for (const bad of [{ manager:original.id }, { skill:'missing' }, { route:'missing' },
    { permissions:['Admin'] }, { active:'false' }, { budget:1 }, { allowed }]) {
    await request(400,{ ...draft, ...bad },etag)
  }
  const task = addTask(original.id,'Review')
  const proof = (await request(200,draft,etag)).headers.etag
  assert.equal(team().get(original.id).role,original.name)
  await request(412,{ ...draft, name:'Different' },proof,true)
  setTask(task.id,'doing')
  await request(409,draft,proof,true)
  setTask(task.id,'todo')
  await request(200,draft,proof,true)
  await request(412,draft,proof,true)
  assert.equal(baseTeam().get(original.id).role,original.name)
  assert.equal(team().get(original.id).role,'Demo')
  assert.deepEqual(team().get(original.id).tools,[])
  // Role files are remembered between requests, but an edit counts at once, and a broken file is refused.
  const role = join(root,'office/agents/backend-developer.md'), saved = readFileSync(role,'utf8')
  writeFileSync(role, saved.replace('- Display name: ' + original.name, '- Display name: ' + original.name + ' Two'))
  assert.equal(baseTeam().get(original.id).role, original.name + ' Two')
  // The same length must not hide an edit.
  writeFileSync(role, saved.replace('- Display name: ' + original.name, '- Display name: ' + original.name + ' Six'))
  assert.equal(baseTeam().get(original.id).role, original.name + ' Six')
  writeFileSync(role, 'broken')
  assert.throws(() => baseTeam())
  writeFileSync(role, saved)
  assert.equal(baseTeam().get(original.id).role, original.name)
  assert.throws(() => setTask(task.id,'doing'), /suspended/)
  assert.throws(() => addTask(original.id,'Another'), /suspended/)
  assert.throws(() => charter('app','api','Draft',true), /suspended/)
  assert.throws(() => execFileSync(process.execPath,['scripts/company.mjs','brief',task.id],
    { cwd:root, env:{}, stdio:'pipe' }), /Suspended/)
  const next = await request(200)
  const restore = await request(200,original,next.headers.etag)
  await request(200,original,restore.headers.etag,true)
  assert.equal(setTask(task.id,'doing').status,'doing')
})

test('an edit within one tick of the clock counts, and a file that rests is opened once', async t => {
  const root = mkdtempSync(path('profiles-')), real = { ...fs }
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); rmSync(root, { recursive:true, force:true }) })
  for (const file of ['scripts','office/company.json','office/routing.json','office/agents','office/skills']) {
    cpSync(path(file), join(root,file), { recursive:true })
  }
  const { baseTeam } = await import(pathToFileURL(join(root,'scripts/team.mjs')).href)
  const role = join(root,'office/agents/backend-developer.md'), saved = readFileSync(role,'utf8')
  const name = () => baseTeam().get('backend-developer').role
  let time = Date.now() + 60000, opened = 0
  t.mock.method(fs, 'statSync', (...all) => Object.assign(real.statSync(...all), { mtimeMs:time, ctimeMs:time }))
  t.mock.method(fs, 'readFileSync', (...all) => { opened++; return real.readFileSync(...all) })
  syncBuiltinESMExports()
  for (const word of ['Two','Six']) {
    writeFileSync(role, saved.replace(/- Display name: .*/, '- Display name: ' + word))
    assert.equal(name(), word)
  }
  time -= 120000
  assert.equal(name(), 'Six')
  opened = 0
  assert.equal(name(), 'Six')
  assert.equal(opened, 0)
})
