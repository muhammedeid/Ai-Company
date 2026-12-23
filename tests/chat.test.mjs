import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { path } from '../scripts/common.mjs'

test('employee model preferences, private status and explicit mocked Instinct chat', async t => {
  const root = mkdtempSync(path('chat-'))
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
  const { team, profile, profileFile } = await load('scripts/team.mjs')
  const { addTask } = await load('scripts/workflow.mjs')
  const id = 'backend-developer'
  const { allowed, modelId, ...legacy } = profile(team().get(id))
  assert.equal(team({ [id]:legacy }).get(id).modelId,'')
  for (const bad of ['../file','https://example.org','bad\nvalue',{},'sk-test']) {
    assert.throws(() => team({ [id]:{ ...legacy, modelId:bad } }))
  }
  const dir = join(root,'office/memory/private')
  mkdirSync(dir,{ recursive:true })
  function save(modelId,active = true) {
    writeFileSync(join(root,profileFile), JSON.stringify({ [id]:{ ...legacy, route:'instinct', modelId, active } }))
  }
  save('demo/model:v2')
  const task = addTask(id,'Private assignment')
  assert.match(execFileSync(process.execPath,['scripts/company.mjs','brief',task.id],
    { cwd:root, env:{}, encoding:'utf8' }), /demo\/model:v2/)
  const token = randomBytes(32).toString('hex')
  const key = randomBytes(20).toString('hex')
  const env = ['WRAPPER_API_KEY','AI_COMPANY_ENABLE_INSTINCT','AI_COMPANY_CLAUDE_PATH','AI_COMPANY_ENABLE_CLAUDE']
  const before = env.map(k => process.env[k])
  t.after(() => env.forEach((k,i) => {
    if (before[i] === undefined) delete process.env[k]
    else process.env[k] = before[i]
  }))
  process.env.WRAPPER_API_KEY = key
  delete process.env.AI_COMPANY_ENABLE_CLAUDE
  delete process.env.AI_COMPANY_ENABLE_INSTINCT
  let calls = 0
  let probes = 0
  let model = 'instinct'
  let suspend = false
  let result = 'Mock answer'
  const transport = async (url, opts) => {
    if (url === 'http://127.0.0.1:8000/v1/models') {
      probes++
      assert.equal(opts.method,'GET')
      assert.equal(opts.body,undefined)
      assert.equal(opts.redirect,'error')
      assert.ok(opts.headers.Authorization === 'Bearer ' + key)
      assert.ok(opts.signal instanceof AbortSignal)
      if (!model) throw Error('Offline')
      return Response.json({ data:[{ id:model }] })
    }
    calls++
    if (suspend) save('instinct',false)
    assert.equal(url,'http://127.0.0.1:8000/v1/chat/completions')
    assert.ok(opts.headers.Authorization === 'Bearer ' + key)
    assert.equal(opts.redirect,'error')
    assert.ok(opts.signal instanceof AbortSignal)
    assert.deepEqual(JSON.parse(opts.body),{
      model:'instinct', stream:false, messages:[{ role:'user', content:'Role: backend-developer\nHello' }]
    })
    return Response.json({ choices:[{ message:{ role:'assistant', content:result } }] })
  }
  app = buildApi({ token, transport })
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  const url = '/v1/chat/' + id
  const get = (route = url) => app.inject({ url:route, headers })
  async function send(status,payload) {
    const res = await app.inject({ url, headers, method:'POST', payload })
    assert.equal(res.statusCode,status)
    return res.json().message
  }
  assert.equal((await app.inject({ url, headers:{ host:headers.host } })).statusCode,401)
  const local = { mode:'local', text:task.id, consent:false, lang:'ar' }
  const external = { mode:'instinct', text:'Hello', consent:true, lang:'en' }
  assert.match((await send(201,local)).reply,/مطلوب/)
  assert.match((await send(201,{ ...local,lang:'en' })).reply,/Private assignment/)
  save('instinct')
  await send(403,external)
  await app.close()
  process.env.AI_COMPANY_ENABLE_INSTINCT = '1'
  app = buildApi({ token, transport })
  save('other')
  await send(403,external)
  save('instinct')
  await send(403,{ ...external,consent:false })
  await send(400,{ ...external,text:key })
  await send(400,{ ...external,text:token })
  await send(400,{ ...external,endpoint:'elsewhere' })
  assert.equal(calls,0)
  assert.equal((await get()).json().instinct,true)
  assert.equal(probes,0)
  model = ''
  await send(502,external)
  model = 'other'
  await send(502,external)
  assert.equal(probes,2)
  assert.equal(calls,0)
  model = 'instinct'
  assert.equal((await send(201,external)).reply,result)
  result = key
  await send(502,external)
  result = 'x'.repeat(33000)
  await send(502,external)
  assert.equal(calls,3)
  assert.equal((await get()).json().messages.length,3)
  assert.deepEqual((await get('/v1/chat/cto')).json().messages,[])
  result = 'Discard this reply'
  suspend = true
  await send(403,external)
  assert.equal(calls,4)
  assert.equal(probes,6)
  await send(403,local)
  assert.equal((await get()).statusCode,403)
  save('instinct')
  assert.equal((await get()).json().messages.length,3)

  if (process.platform === 'linux') {
    // Exercise the real process boundary with a disposable executable and no network.
    const file = join(root,'claude')
    writeFileSync(file,`#!/bin/sh
set -eu
if [ "$1" = auth ]; then
  echo '{"loggedIn":true,"authMethod":"claude.ai"}'
  exit 0
fi
[ "$1" = -p ]
[ "$(/bin/cat)" = "Role: devops-engineer
Hello" ]
echo '{"type":"result","subtype":"success","is_error":false,"result":"CLI test reply"}'
`,{ mode:0o700 })
    process.env.AI_COMPANY_ENABLE_CLAUDE = '1'
    process.env.AI_COMPANY_CLAUDE_PATH = file
    const route = '/v1/chat/devops-engineer'
    const ask = (modelId,consent=true) => app.inject({ url:route, headers, method:'POST',
      payload:{ ...external, mode:'claude', modelId, consent } })
    assert.equal((await get(route)).json().claude,'sonnet')
    assert.equal((await ask('opus')).statusCode,403)
    assert.equal((await ask('sonnet',false)).statusCode,403)
    assert.equal((await ask('sonnet')).statusCode,201)
    assert.equal((await get(route)).json().messages[0].reply,'CLI test reply')
    assert.equal((await get()).json().messages.length,3)
    assert.equal(calls,4)
  }
})

test('a slow Instinct reply fits below the browser limit', async t => {
  const { ask } = await import('../apps/api/src/chat.mjs')
  const limits = []
  const timeout = AbortSignal.timeout
  t.mock.method(AbortSignal, 'timeout', ms => { limits.push(ms); return timeout.call(AbortSignal, ms) })
  const transport = async url => Response.json(url.endsWith('/models')
    ? { data:[{ id:'instinct' }] }
    : { choices:[{ message:{ role:'assistant', content:'Ready' } }] })
  assert.equal(await ask(transport, '', 'qa-engineer', 'Hello', () => {}), 'Ready')
  assert.deepEqual(limits, [3000, 120000])
})
