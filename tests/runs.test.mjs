import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('explicit, bounded draft and independent review with mocked providers', async t => {
  const root = mkdtempSync(path('runs-'))
  let api
  const env = { ...process.env }
  t.after(async () => {
    process.env = env
    try { await api?.close() } finally { rmSync(root,{ recursive:true, force:true }) }
  })
  for (const file of ['apps/api/src','scripts','office/company.json','office/templates',
    'office/routing.json','office/agents','office/skills']) {
    cpSync(path(file),join(root,file),{ recursive:true })
  }
  mkdirSync(join(root,'office/board'))
  const task = { id:'T013', project:'company', title:'Fix parser', owner:'backend-developer', status:'doing', after:[] }
  const save = () => writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({
    version:1, projects:[{ id:'company', brief:'Private brief' }], tasks:[task]
  }))
  save()
  const file = join(root,process.platform === 'win32' ? 'claude.exe' : 'claude')
  writeFileSync(file,'')
  process.env.AI_COMPANY_CLAUDE_PATH = file
  process.env.AI_COMPANY_ENABLE_CLAUDE = '1'
  process.env.AI_COMPANY_ENABLE_INSTINCT = '1'
  delete process.env.WRAPPER_API_KEY
  const prompts = []
  const transport = async (url,opts) => {
    if (url.endsWith('/models')) return Response.json({ data:[{ id:'instinct' }] })
    prompts.push(JSON.parse(opts.body).messages[0].content)
    return Response.json({ choices:[{ message:{ role:'assistant', content:'```js\nreturn 1\n```' } }] })
  }
  const executeClaude = async (_,args,opts,input) => {
    if (args[0] === 'auth') return { loggedIn:true, authMethod:'claude.ai' }
    prompts.push(input)
    if(input.includes('offline-test')) throw Error('Offline')
    return { type:'result', subtype:'success', is_error:false, result:'Check edge cases' }
  }
  const token = randomBytes(32).toString('hex')
  const { buildApi } = await import(pathToFileURL(join(root,'apps/api/src/server.mjs')).href)
  api = buildApi({ token, transport, executeClaude })
  const url = '/v1/runs/T013'
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  const get = () => api.inject({ method:'GET', url, headers })
  const { revision, providers, remaining } = (await get()).json()
  assert.deepEqual(providers,['instinct','sonnet','haiku','opus'])
  assert.equal(remaining,6)
  assert.equal((await get()).json().title,task.title)
  assert.equal((await get()).json().acceptance,'')
  const body = { revision, action:'draft', provider:'instinct', consent:true, filename:'parse.js', source:'return 0', proposal:'' }
  const post = changes => api.inject({ method:'POST', url, headers, payload:{ ...body, ...changes } })
  for (const changes of [{ filename:'../parse.js' }, { source:token }, { source:'\0' },
    { proposal:'unexpected' }, { source:'x'.repeat(3001) }, { extra:true }]) {
    assert.equal((await post(changes)).statusCode,400)
  }
  assert.equal((await post({ consent:false })).statusCode,403)
  assert.equal((await post({ provider:'auto' })).statusCode,403)
  assert.equal((await post({ revision:'old' })).statusCode,412)
  assert.equal((await post({ source:'x'.repeat(50000) })).statusCode,413)
  assert.equal(prompts.length,0)
  assert.deepEqual((await post()).json(),{ text:'return 1', remaining:5 })
  assert.deepEqual((await post({ action:'review', proposal:'return 1', provider:'sonnet' })).json(),
    { text:'Check edge cases', remaining:4 })
  assert.match(prompts[0],/^Role: backend-developer/)
  assert.match(prompts[1],/^Role: code-reviewer/)
  assert.match(prompts[1],/"proposal":"return 1"/)
  assert.ok(!prompts.join('').includes('Private brief'))
  task.title = 'Updated'
  save()
  assert.equal((await post()).statusCode,412)
  task.title = 'Fix parser'
  save()
  assert.equal((await post({ provider:'sonnet',source:'offline-test' })).statusCode,502)
  assert.equal((await get()).json().remaining,3)
  for (let i = 0; i < 3; i++) assert.equal((await post()).statusCode,200)
  assert.equal((await post()).statusCode,429)
  assert.equal(prompts.length,6)
})
