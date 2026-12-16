import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {path} from '../scripts/common.mjs'

test('Azure DevOps Server project from offline planning to consent-gated Smart preview',async t=>{
  const root=mkdtempSync(path('ci-preview-'))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const file of ['apps/api/src','scripts','office/agents','office/skills','office/templates','office/company.json','office/routing.json','packages/memory'])
    cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/memory/private'),{recursive:true})
  writeFileSync(join(root,'office/memory/private/board.json'),JSON.stringify({version:1,projects:[],tasks:[]}))
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'mock')
  Object.assign(process.env,{AI_COMPANY_ENABLE_CLAUDE:'1',AI_COMPANY_CLAUDE_PATH:cli,AI_COMPANY_ENABLE_AGY:'0',AI_COMPANY_ENABLE_INSTINCT:'1'})
  const {buildApi}=await import(pathToFileURL(join(root,'apps/api/src/server.mjs')))
  const token=randomBytes(32).toString('hex')
  let calls=0
  function deny(){calls++;throw Error('Unexpected provider request')}
  api=buildApi({token,transport:deny,executeClaude:deny})
  async function post(url,payload,status=200){
    const response=await api.inject({method:'POST',url,headers:{host:'127.0.0.1:4317',authorization:'Bearer '+token},payload})
    assert.equal(response.statusCode,status,url+' '+response.statusCode)
    return response.json()
  }
  const input={id:'ci-retry-demo',brief:'CI retry checks for an Azure DevOps Server pipeline building .NET and deploying to IIS with rollback. Draft only.',mode:'auto',strategy:'balanced',lang:'en',ai:false,consent:false}
  const {tasks,revision}=await post('/v1/planner/preview',input)
  assert.deepEqual(tasks.map(t=>t.owner),['business-analyst','devops-engineer','devops-engineer','qa-engineer','code-reviewer'])
  assert.deepEqual(tasks.map(t=>t.after),[[],[0],[1],[1,2],[1,2,3]])
  await post('/v1/planner/commit',{...input,tasks,revision,approved:true},201)
  const url='/v1/worker/'+input.id
  const opts={model:'smart',shared:true,opus:false,claudeLimit:5,limit:5,reuse:false,drafts:false,ciBenchmark:true}
  const first=await post(url+'/preview',opts)
  assert.equal(first.queue.length,1)
  assert.equal(first.queue[0].owner,'business-analyst')
  const plan=await post(url+'/preview',{...opts,drafts:true})
  t.diagnostic(JSON.stringify(plan.queue.map(({owner,tier,provider})=>[owner,tier,provider])))
  assert.equal(plan.queue.length,5)
  assert.ok(plan.queue.every(row=>row.provider==='sonnet'))
  await post(url+'/start',{ticket:plan.ticket,consent:false},403)
  await post(url+'/preview',{...opts,ciBenchmark:'true'},400)
  assert.equal(calls,0)
})
