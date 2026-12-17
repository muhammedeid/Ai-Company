import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import child from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {path} from '../scripts/common.mjs'

test('portable provider, smart opt-in, preview, consent and restricted chat',async t=>{
  const env={...process.env}
  const root=mkdtempSync(path('provider-check-'))
  const load=p=>import(pathToFileURL(join(root,p)))
  let api
  t.after(async()=>{
    t.mock.restoreAll()
    syncBuiltinESMExports()
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const file of ['apps/api/src','apps/web/src','scripts','office/agents','office/skills','office/templates','office/company.json','office/routing.json','packages/memory'])
    cpSync(path(file),join(root,file),{recursive:true})
  child.execFileSync(process.execPath,['scripts/connect-agy.mjs','--apply'],{cwd:root})
  const exe=join(root,process.platform==='win32'?'agy.exe':'agy')
  writeFileSync(exe,'mock')
  const owner='backend-developer'
  mkdirSync(join(root,'office/memory/private'),{recursive:true})
  writeFileSync(join(root,'office/memory/private/board.json'),JSON.stringify({version:1,projects:[{id:'demo',brief:'Synthetic'}],
    tasks:[{id:'T001',project:'demo',owner,status:'todo',after:[],title:'Prepare example'}]}))
  const provider='agy:Test Model'
  process.env.AI_COMPANY_AGY_PATH=exe
  process.env.AI_COMPANY_AGY_MODEL='Test Model'
  process.env.AI_COMPANY_ENABLE_AGY='0'
  const agy=await load('apps/api/src/antigravity.mjs')
  assert.equal(agy.agyProvider(),null)
  process.env.AI_COMPANY_ENABLE_AGY='1'
  assert.equal(agy.agyProvider(),provider)
  const {decide}=await load('apps/api/src/routing.mjs')
  const task={owner:'business-analyst',title:'Define scope'}
  assert.equal(decide(task,[provider,'sonnet'],{claudeLimit:1},0).provider,'sonnet')
  assert.equal(decide(task,[provider],{antigravity:true},0).provider,provider)
  assert.equal(decide(task,['sonnet'],{antigravity:true},0).hold,'provider')
  const prompts=[]
  let step='agent_response'
  t.mock.method(child,'execFile',(file,args,opts,cb)=>{
    assert.equal(file,exe)
    assert.equal(opts.shell,false)
    assert.equal(opts.env.AI_COMPANY_TOKEN,undefined)
    return {stdin:{on(){},end(input){
      if(args[0]==='login')return cb(null,'')
      assert.ok(args.includes('--sandbox')&&args.includes('--disable-slash-commands'))
      const message=JSON.parse(input).message.content
      assert.ok(!args.join(' ').includes(message))
      prompts.push(message)
      cb(null,[{event:'init',init:{permission_mode:'strict'}},{event:'step_update',step_update:{step_type:step}},
        {event:'result',result:{status:'SUCCESS',num_turns:1,response:'Test reply'}}].map(r=>JSON.stringify(r)).join('\n'))
    }}}
  })
  syncBuiltinESMExports()
  const {buildApi}=await load('apps/api/src/server.mjs')
  const token=randomBytes(32).toString('hex')
  api=buildApi({token,transport:()=>assert.fail('Unexpected transport')})
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  async function call(url,payload,status=200){
    const r=await api.inject({url,method:payload?'POST':'GET',headers,payload})
    assert.equal(r.statusCode,status,url)
    return r.json()
  }
  const url='/v1/chat/'+owner
  const data={text:'Hello',mode:'antigravity',lang:'en',modelId:provider,consent:true}
  assert.equal((await call(url)).antigravity,provider)
  await call(url,{...data,consent:false},403)
  await call(url,{...data,modelId:'agy:other'},403)
  const preview=await call('/v1/worker/demo/preview',{model:'antigravity',limit:1,drafts:false,reuse:false})
  assert.equal(preview.queue[0].provider,provider)
  assert.equal(preview.queue[0].execution.id,'antigravity-plan')
  assert.equal(preview.queue[0].execution.workspaceWrite,false)
  await call('/v1/worker/demo/start',{ticket:preview.ticket,consent:false},403)
  const room='/v1/rooms/T001'
  const {revision}=await call(room)
  const body={revision,kind:'ask',provider,reference:'',target:owner,text:'Example?',consent:false}
  const {prompt}=await call(room+'/preview',body)
  assert.equal(prompts.length,0)
  await call(room,{...body,consent:true})
  assert.deepEqual(prompts,[prompt])
  assert.equal((await call(url,data,201)).message.reply,'Test reply')
  step='run_command'
  await call(url,data,502)
  assert.equal((await call(url)).messages.length,1)
  writeFileSync(exe,'changed mock')
  assert.equal(agy.agyProvider(),null)
})
