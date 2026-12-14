import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('private activity replay and board-bound local decisions', async t => {
  const root = mkdtempSync(path('activity-'))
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
    version:1, projects:[{ id:'company', brief:'Check activity' }], tasks:[]
  }))
  const load = file => import(pathToFileURL(join(root,file)).href)
  const { buildApi } = await load('apps/api/src/server.mjs')
  const { addTask, setTask } = await load('scripts/workflow.mjs')
  const taskId = addTask('backend-developer','Review a change').id
  const other = addTask('backend-developer','Other task').id
  let time = 1000000
  const token = randomBytes(32).toString('hex')
  app = buildApi({ token, now:() => time })
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  const get = url => app.inject({ url, headers })
  const revision = async () => (await get('/v1/board')).headers.etag
  const post = async (status, payload, tag) => {
    const res = await app.inject({
      url:'/v1/activity', method:'POST', payload,
      headers:tag ? { ...headers, 'if-match':tag } : headers
    })
    assert.equal(res.statusCode, status)
    return res.json().event
  }
  const start = '/v1/activity/0'
  assert.equal((await app.inject({ url:start, headers:{ host:headers.host } })).statusCode,401)
  assert.deepEqual((await get(start)).json(), { events:[], cursor:0 })
  assert.equal((await get('/v1/activity/-1')).statusCode,400)
  assert.equal((await get('/v1/activity/1')).statusCode,409)
  await post(404,{ kind:'note', taskId:'T999', text:'Unknown task' })
  await post(400,{ kind:'note', taskId, text:token })
  const note = await post(201,{ kind:'note', taskId, text:'Review this proposal' })
  const summary = await post(201,{ kind:'summary', taskId, text:'Meeting summary' })
  assert.deepEqual((await get(start)).json(), { events:[note, summary], cursor:2 })
  assert.deepEqual((await get('/v1/activity/1')).json(), { events:[summary], cursor:2 })

  const tag = await revision()
  const draft = { kind:'review', taskId, action:'Rename', target:'Demo', diff:'Demo to Example', cost:0 }
  await post(428,draft)
  await post(400,{ ...draft, cost:1 },tag)
  const request = await post(201,draft,tag)
  assert.deepEqual(request, { ...draft, seq:3, at:time, expires:time + 900000, revision:tag })
  const decision = { kind:'decision', taskId, review:request.seq, decision:'approve' }
  await post(409,{ ...decision, taskId:other },tag)
  await post(400,{ ...decision, target:'Different' },tag)
  await post(201,decision,tag)
  await post(409,{ ...decision, decision:'reject' },tag)
  assert.equal(await revision(),tag)
  assert.deepEqual((await get('/v1/approvals')).json(), { available:false, approvals:[] })

  const expired = await post(201,draft,tag)
  time = expired.expires
  await post(412,{ ...decision, review:expired.seq },tag)
  const stale = await post(201,draft,tag)
  setTask(taskId,'doing')
  await post(412,{ ...decision, review:stale.seq },tag)
  await post(412,{ ...decision, review:stale.seq },await revision())
  assert.deepEqual((await get('/v1/activity/6')).json(), { events:[], cursor:6 })
})
