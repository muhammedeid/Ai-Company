import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('durable task rooms, explicit previews and stale provider replies', async t => {
  const root = mkdtempSync(path('rooms-'))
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
  mkdirSync(join(root,'docs/tasks'),{recursive:true})
  cpSync(path('docs/tasks/P32.md'),join(root,'docs/tasks/P32.md'))
  const task = { id:'T013', project:'company', title:'Fix parser', owner:'backend-developer', status:'todo', after:[] }
  const project = { id:'company', brief:'Private brief' }
  const save = () => writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({
    version:1, projects:[project], tasks:[task,{ ...task, id:'T014', title:'Other topic' },{...task,id:'P32',title:'Prepare local packaging and recovery'}]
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
  let response = 'Check edge cases'
  const executeClaude = async (_,args,opts,input) => {
    if (args[0] === 'auth') return { loggedIn:true, authMethod:'claude.ai' }
    prompts.push(input)
    if (input.includes('stale-test')) { task.title = 'Changed'; save() }
    return { type:'result', subtype:'success', is_error:false, result:response }
  }
  const token = randomBytes(32).toString('hex')
  const { buildApi } = await import(pathToFileURL(join(root,'apps/api/src/server.mjs')).href)
  api = buildApi({ token, transport, executeClaude })
  const url = '/v1/rooms/T013'
  const headers = { host:'127.0.0.1:4317', authorization:'Bearer ' + token }
  const get = async (route = url) => (await api.inject({ method:'GET', url:route, headers })).json()
  let room = await get()
  const probe = { method:'POST', url:'/v1/providers/claude/check', headers, payload:{} }
  assert.equal((await api.inject({...probe,headers:{host:headers.host}})).statusCode,401)
  assert.equal((await api.inject({...probe,payload:{text:'no prompts'}})).statusCode,400)
  assert.deepEqual((await api.inject(probe)).json(),{status:'signed-in'})
  assert.deepEqual(await get(),room)
  assert.deepEqual(prompts,[])
  const target = 'code-reviewer'
  const post = (changes, preview = false) => api.inject({
    method:'POST', url:url + (preview ? '/preview' : ''), headers,
    payload:{ revision:room.revision, kind:'invite', target, text:'', provider:'', consent:false, reference:'', ...changes }
  })
  const commit = async changes => {
    const res = await post(changes)
    assert.equal(res.statusCode,200)
    room = res.json()
  }
  assert.deepEqual(room.participants,[task.owner])
  assert.deepEqual(room.suggestion,{provider:'sonnet',tier:'implementation',policy:{rule:'standard',call:1,limit:1}})
  assert.equal(prompts.length,0)
  assert.equal(room.events[0].kind,'assignment')
  assert.equal((await post({ kind:'handoff' })).statusCode,409)
  assert.equal((await post({ target:'unknown' })).statusCode,403)
  assert.equal((await post({ text:token })).statusCode,400)
  assert.equal((await post({ text:'x'.repeat(1501) })).statusCode,400)
  const start={kind:'start',target:task.owner,provider:'sonnet',text:'Start requirements analysis'}
  assert.equal((await post({...start,consent:true})).statusCode,403)
  assert.equal((await post({...start,target},true)).statusCode,403)
  const original = room.revision
  await commit({})
  assert.equal((await post({ revision:original })).statusCode,412)
  await commit({ kind:'handoff' })
  await commit({ kind:'manual', text:'Check boundaries' })
  await commit({ kind:'note', target:'', text:'Include empty input' })
  assert.equal(room.lead,target)
  assert.deepEqual((await get('/v1/rooms')).rooms,[
    { id:task.id, participants:[task.owner,target], lead:target }
  ])
  assert.equal((await get('/v1/rooms/T014')).events.length,1)
  assert.equal((await get('/v1/board')).tasks[0].owner,task.owner)
  const question = { kind:'review', provider:'sonnet', text:'Any gaps?', reference:'selected snippet' }
  assert.equal((await post(question)).statusCode,403)
  assert.equal((await post({ ...question, consent:true })).statusCode,403)
  assert.equal((await post({ ...question, reference:'password=abcd' },true)).statusCode,400)
  const { prompt } = (await post(question,true)).json()
  for (const value of ['Private brief','Fix parser','Check boundaries','selected snippet','"persona"']) {
    assert.ok(prompt.includes(value))
  }
  assert.ok(!prompt.includes('Other topic'))
  assert.ok(!prompt.includes('Include empty input'))
  assert.equal((await post({ ...question, text:'changed', consent:true })).statusCode,403)
  assert.equal(prompts.length,0)
  await commit({ ...question, consent:true })
  assert.equal(prompts[0],prompt)
  assert.equal(room.events.at(-1).text,'Check edge cases')
  assert.equal(room.events.at(-1).actor,target)
  assert.equal(room.remaining,5)
  const ask = { kind:'ask', provider:'instinct', text:'Example?' }
  const preview = (await post(ask,true)).json()
  assert.equal(preview.execution.id,'instinct-shared')
  assert.equal(preview.execution.shared,true)
  assert.equal(preview.execution.commandAccess,false)
  assert.equal((await post({...ask,harness:'freehand'},true)).statusCode,400)
  await commit({ ...ask, consent:true })
  assert.equal(prompts[1],preview.prompt)
  assert.ok(!preview.prompt.includes(question.reference))
  const packaging = await get('/v1/rooms/P32')
  const packagingPreview = await api.inject({
    method:'POST',url:'/v1/rooms/P32/preview',headers,
    payload:{...question,revision:packaging.revision,target:task.owner,consent:false}
  })
  assert.match(packagingPreview.json().prompt,/restore a synthetic database/)
  assert.ok(!prompt.includes('restore a synthetic database'))

  const long = 'الهدف Windows Server 2022. '+ 'اختبار الاسترجاع 🧪 '.repeat(65) + 'النهاية'
  await commit({kind:'manual',target:task.owner,text:long})
  const follow = (await post(question,true)).json()
  const context = JSON.parse(follow.prompt.slice(follow.prompt.indexOf('{')))
  assert.equal(context.recent.at(-1).text,long)
  assert.equal(follow.latestReplyMissing,false)
  assert.ok(follow.prompt.length<=8000)
  assert.ok(!follow.prompt.includes('Include empty input'))
  response = 'م'.repeat(7900)
  await commit({...question,consent:true})
  assert.equal(prompts.at(-1),follow.prompt)
  const overflow = (await post(question,true)).json()
  assert.equal(overflow.latestReplyMissing,true)
  assert.ok(overflow.omitted>0)
  assert.ok(overflow.prompt.length<=8000)
  assert.ok(!overflow.prompt.includes('م'.repeat(20)))
  assert.equal(room.events.at(-1).text,response)
  response = 'Check edge cases'
  const stale = { ...question, text:'stale-test' }
  assert.equal((await post(stale,true)).statusCode,200)
  assert.equal((await post({ ...stale, consent:true })).statusCode,412)
  assert.deepEqual((await get()).events,room.events)
  assert.equal((await get('/v1/board')).tasks[0].status,'todo')
  room=await get()
  response='  '
  await post(start,true)
  assert.equal((await post({...start,consent:true})).statusCode,502)
  room=await get()
  assert.equal(room.start.status,'todo')
  assert.equal(room.started,undefined)
  response='What is the required KPI?'
  await post(start,true)
  await commit({...start,consent:true})
  assert.equal(room.start.status,'waiting')
  assert.equal(room.suggestion,null)
  const savedTask=(await get('/v1/board')).tasks[0]
  assert.equal(savedTask.status,'waiting')
  assert.equal(savedTask.reason,'Review saved kickoff reply')
  assert.equal(room.started.actor,task.owner)
  assert.equal(room.events.at(-1).text,response)
  assert.equal((await post(start,true)).statusCode,409)
  // Only direct prerequisites, in dependency order. No real provider calls.
  const parents = ['T021','T022','T023','T024'].map(id=>({
    ...task,id,title:'Input '+id,status:'done',result:'Reviewed '+id
  }))
  const saveInputs = () => writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({
    version:1,projects:[project],tasks:[...parents,{...task,after:['T023','T021','T022']}]
  }))
  saveInputs()
  room = await get()
  const expected = ['T023','T021','T022'].map(id=>({id,result:'Reviewed '+id}))
  assert.deepEqual(room.start.handoff,{outcomes:expected,omitted:[]})
  const handoffPreview = (await post(question,true)).json().prompt
  assert.deepEqual(JSON.parse(handoffPreview.slice(handoffPreview.indexOf('{'))).outcomes,expected)
  assert.ok(!handoffPreview.includes('Reviewed T024'))
  const sentBefore = prompts.length
  parents[0].result='Updated input'
  saveInputs()
  assert.equal((await post({...question,consent:true})).statusCode,412)
  assert.equal(prompts.length,sentBefore)
  project.archived = true
  save()
  room = await get()
  assert.equal((await post({ kind:'manual', text:'Archived' })).statusCode,409)
})
