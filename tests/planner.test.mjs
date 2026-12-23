import { openStore } from '../packages/storage/open.mjs'
import { importBoard, exportBoard } from '../packages/storage/import.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('planner reviews exact scope, assignment mode, consent and current board before commit', async t => {
  const root = mkdtempSync(path('planner-'))
  t.after(() => rmSync(root,{ recursive:true, force:true }))
  for (const file of ['apps/api/src','scripts','office/company.json','office/agents','office/skills','office/routing.json']) {
    cpSync(path(file),join(root,file),{ recursive:true })
  }
  mkdirSync(join(root,'office/board'))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({ version:1, projects:[], tasks:[] }))
  const { registerPlanner } = await import(pathToFileURL(join(root,'apps/api/src/planner.mjs')).href)
  const { board } = await import(pathToFileURL(join(root,'scripts/workflow.mjs')).href)
  const handlers = {}
  const app = { post(url,...args) { handlers[url] = args.at(-1) } }
  function check(ok,status = 400) {
    if (!ok) throw Error(String(status))
  }
  let calls = 0
  let output = '{}'
  registerPlanner(app,{
    check, sensitive:value => value.includes('private-value'),
    text(value,n) {
      check(typeof value === 'string' && value.trim() && value.length <= n)
      return value.trim()
    },
    complete:async ({ prompt,consent,modelId }) => {
      calls++
      assert.equal(consent,true)
      assert.equal(modelId,'sonnet')
      assert.ok(prompt.includes('A mobile app'))
      return output
    }
  })
  const preview = body => handlers['/v1/planner/preview']({ body })
  const commit = async body => handlers['/v1/planner/commit']({ body }, {
    code(status) { assert.equal(status,201); return this },
    send(result) { return result }
  })
  const input = { id:'demo',brief:'A mobile app',mode:'auto',strategy:'quality',lang:'en',ai:false,consent:false }
  const ops = await preview({ ...input, strategy:'balanced', brief:'Azure DevOps pipeline for SQL permissions and IIS' })
  for (const [owner,model] of [['devops-engineer','sonnet'],['database-engineer','sonnet'],['security-engineer','opus']]) {
    assert.ok(ops.tasks.some(t=>t.owner===owner && t.modelId===model))
  }
  const { revision,tasks } = await preview(input)
  assert.ok(tasks.some(t => t.owner === 'mobile-developer' && t.modelId === 'opus'))
  assert.equal(board().tasks.length,0)
  const request = { ...input,revision,tasks,approved:true }
  await assert.rejects(commit({ ...request,approved:false }),/403/)
  await assert.rejects(commit({ ...request,brief:'changed' }),/412/)
  await assert.rejects(commit({ ...request,tasks:[{ ...tasks[0],modelId:'sonnet' }] }),/412/)
  const manual = { ...input,mode:'manual',lang:'ar' }
  const draft = await preview(manual)
  assert.equal(draft.tasks[0].owner,'')
  assert.match(draft.tasks[0].title,/حدد/)
  const assign = { ...manual,revision:draft.revision,tasks:draft.tasks,approved:true }
  await assert.rejects(commit(assign),/400/)
  await assert.rejects(commit({ ...assign,tasks:[{ ...tasks[0],after:[0] }] }),/400/)
  await assert.rejects(commit({ ...assign,tasks:[{ ...tasks[0],modelId:'../bad' }] }),/400/)
  await assert.rejects(preview({ ...input,ai:true }),/403/)
  const ai = { ...input,ai:true,consent:true }
  await assert.rejects(preview({ ...ai,brief:'private-value' }),/400/)
  assert.equal(calls,0)
  await assert.rejects(preview(ai),/502/)
  output = JSON.stringify({ questions:['Who?'],tasks:tasks.map(({ route,modelId,...row }) => row) })
  assert.equal((await preview(ai)).tasks.length,tasks.length)
  assert.equal(calls,2)
  assert.deepEqual(await commit(request),{ id:'demo' })
  const db = openStore()
  try {
    importBoard(db,board())
    assert.deepEqual(exportBoard(db),board())
  } finally { db.close() }
  assert.equal(board().tasks[0].status,'todo')
  assert.equal(board().tasks[0].acceptance,tasks[0].acceptance)
  assert.deepEqual(board().tasks[1].after,[board().tasks[0].id])
  await assert.rejects(commit(request),/412/)
  assert.equal(calls,2)
})

test('long briefs end task titles on a whole word', async () => {
  const { offline } = await import('../apps/api/src/planner.mjs')
  const brief = 'لوحة ويب مع API لعرض نتائج البناء مع فلترة بالمشروع والتاريخ'
  const words = new Set(brief.split(' '))
  for (const { title } of offline({ brief, lang:'ar' }).tasks) {
    assert.ok(title.endsWith('…'))
    assert.ok(words.has(title.slice(0,-1).split(' ').at(-1)), title)
  }
  assert.ok(offline({ brief:'Short brief', lang:'en' }).tasks[0].title.endsWith('Short brief'))
})
