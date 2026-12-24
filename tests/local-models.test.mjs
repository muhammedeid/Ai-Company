import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {cpSync,mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'

const lines=(...rows)=>rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
async function fixture(t,{brief='Team lunch list',task={}}={}){
  const root=mkdtempSync(path('local-models-'))
  const env={...process.env}
  const seen=[]
  const behavior={tags:[{name:'deepseek-r1:8b',size:5e9},{name:'gpt-big:cloud',remote_host:'https://ollama.com'},{name:'../bad'}],
    chat:()=>lines({message:{content:'<think>hidden plan</think>'},done:false},{message:{content:'# Draft\n\nLunch list'},done:false},{message:{content:''},done:true,done_reason:'stop'})}
  const server=http.createServer((req,res)=>{
    let raw=''
    req.on('data',c=>{raw+=c})
    req.on('end',()=>{
      const body=raw?JSON.parse(raw):undefined
      seen.push({url:req.url,body})
      const reply=req.url==='/api/tags'?JSON.stringify({models:behavior.tags}):req.url==='/v1/models'?JSON.stringify({data:[{id:'qwen-local'}]}):
        req.url==='/api/chat'?behavior.chat(body):JSON.stringify({choices:[{message:{role:'assistant',content:'Ready'},finish_reason:'stop'}],...behavior.usage?{usage:{prompt_tokens:behavior.usage(body)}}:{}})
      if(reply===undefined)return
      if(reply===null){res.statusCode=400;res.end('{"error":"the input length exceeds the context length"}')}else res.end(reply)
    })
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const {port}=server.address()
  let api
  t.after(async()=>{
    process.env=env
    await api?.close()
    await new Promise(resolve=>server.close(resolve))
    await delay(30)
    rmSync(root,{recursive:true,force:true})
  })
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])
    cpSync(path(file),join(root,file),{recursive:true})
  mkdirSync(join(root,'office/board'))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:'lunch',brief}],
    tasks:[{id:'T001',project:'lunch',owner:'technical-writer',title:'Explain the lunch list',status:'todo',after:[],route:'claude-standard',modelId:'sonnet',acceptance:'Covers the list',rationale:'Test',...task}]}))
  const load=file=>import(pathToFileURL(join(root,file)).href)
  ;(await load('scripts/workflow.mjs')).initializeWorkspace()
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'fake')
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  process.env.AI_COMPANY_CLAUDE_PATH=cli
  const token=randomBytes(32).toString('hex'),headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const claude=[]
  const {buildApi}=await load('apps/api/src/server.mjs')
  api=buildApi({token,mandateOptions:{interval:10},executeClaude:async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    claude.push(input)
    return {type:'result',subtype:'success',is_error:false,result:input.includes('First line exactly APPROVE')?'APPROVE\nGood':'# Draft\n\nFrom Claude'}
  }})
  const call=async(method,url,payload)=>{
    const r=await api.inject({method,url,headers,...(payload?{payload}:{})})
    return {status:r.statusCode,...(r.body?r.json():{})}
  }
  return {root,port,seen,behavior,call,claude,close:()=>new Promise(resolve=>server.close(resolve))}
}

test('the owner finds, adds, tries and removes a model on this computer only',async t=>{
  const {root,port,call,seen}=await fixture(t)
  const post=(name,body)=>call('POST','/v1/local-models/'+name,body)
  assert.deepEqual((await call('GET','/v1/local-models')).models,[])
  assert.equal((await call('GET','/v1/providers')).providers.some(p=>p.id==='local'),false)
  for(const bad of [{kind:'ollama',port:80},{kind:'ollama',port:4317},{kind:'web',port},{kind:'ollama',port,host:'example.com'},{kind:'ollama',port:String(port)}])
    assert.equal((await post('find',bad)).status,400)
  assert.deepEqual((await post('find',{kind:'ollama',port})).found,[{model:'deepseek-r1:8b',cloud:false,size:5e9},{model:'gpt-big:cloud',cloud:true}])
  assert.equal((await post('add',{kind:'ollama',port,model:'missing'})).status,404)
  assert.equal((await post('add',{kind:'ollama',port,model:'deepseek-r1:8b'})).status,200)
  assert.equal((await post('add',{kind:'ollama',port,model:'deepseek-r1:8b'})).status,409)
  await post('add',{kind:'compatible',port,model:'qwen-local'})
  const row=(await call('POST','/v1/providers/check',{})).providers.find(p=>p.id==='local')
  assert.deepEqual([row.status,row.models],['selectable',['local:deepseek-r1:8b','local:qwen-local']])
  assert.ok((await call('GET','/v1/rooms/T001')).providers.includes('local:deepseek-r1:8b'))
  const tried=await post('test',{model:'deepseek-r1:8b'})
  assert.equal(tried.reply,'# Draft Lunch list')
  assert.equal((await post('test',{model:'qwen-local'})).reply,'Ready')
  const sent=seen.find(r=>r.url==='/api/chat').body
  assert.deepEqual([sent.truncate,sent.shift,sent.options],[false,false,{num_ctx:8192}])
  assert.deepEqual((await post('remove',{model:'qwen-local'})).models.map(m=>m.model),['deepseek-r1:8b'])
  assert.deepEqual(JSON.parse(readFileSync(join(root,'office/memory/private/local-models.json'),'utf8')).models,[{kind:'ollama',port,model:'deepseek-r1:8b',cloud:false}])
})

test('cut or failed replies are refused, and a closed program is reported',async t=>{
  const {port,call,behavior,close}=await fixture(t)
  await call('POST','/v1/local-models/add',{kind:'ollama',port,model:'deepseek-r1:8b'})
  for(const chat of [()=>lines({message:{content:'Half'},done:true,done_reason:'length'}),()=>lines({message:{content:'Half'},done:false}),
    ()=>lines({error:'out of memory'}),()=>lines({message:{content:'<think>only</think>'},done:true}),()=>lines({message:{content:'bad \ufffd text'},done:true}),()=>null]){
    behavior.chat=chat
    assert.equal((await call('POST','/v1/local-models/test',{model:'deepseek-r1:8b'})).status,502)
  }
  await close()
  assert.equal((await call('POST','/v1/providers/check',{})).providers.find(p=>p.id==='local').status,'local-offline')
  assert.equal((await call('POST','/v1/local-models/find',{kind:'ollama',port})).status,502)
})

for(const working of [true,false])test('a mandate lets the local model write a document that Claude reviews'+(working?'':', and falls back to Claude when it fails'),async t=>{
  const {port,call,behavior,claude,seen}=await fixture(t)
  await call('POST','/v1/local-models/add',{kind:'ollama',port,model:'deepseek-r1:8b'})
  if(!working)behavior.chat=()=>null
  const url='/v1/worker/lunch'
  const {offer}=(await call('GET',url)).mandate
  assert.deepEqual(offer.local,['local:deepseek-r1:8b'])
  const start=extra=>call('POST',url+'/mandate',{action:'start',requests:10,antigravity:false,opus:false,scope:offer.scope,consent:true,...extra})
  assert.equal((await start({local:'local:other'})).status,400)
  assert.equal((await start({local:'local:deepseek-r1:8b'})).status,200)
  let state
  for(let i=0;i<300;i++){state=await call('GET',url);if(state.mandate.state==='finished')break;await delay(10)}
  assert.equal(state.mandate.state,'finished',JSON.stringify(state.mandate))
  assert.equal(seen.filter(r=>r.url==='/api/chat').length,1)
  assert.equal(state.items[0].provider,working?'local:deepseek-r1:8b':'sonnet')
  assert.equal(state.items[0].votes[0].provider,'sonnet')
  assert.equal(claude.length,working?1:2)
  assert.equal(state.mandate.used,working?2:3)
})

for(const [name,options] of [['code',{task:{owner:'frontend-developer',title:'Build the lunch page',acceptance:'Responsive css and design'}}],
  ['work of a sensitive project',{brief:'Store payments and customer data'}]])test('a mandate never gives '+name+' to the local model',async t=>{
  const {port,call,claude,seen}=await fixture(t,options)
  await call('POST','/v1/local-models/add',{kind:'ollama',port,model:'deepseek-r1:8b'})
  const url='/v1/worker/lunch',{offer}=(await call('GET',url)).mandate
  assert.equal((await call('POST',url+'/mandate',{action:'start',requests:3,antigravity:false,opus:false,scope:offer.scope,consent:true,local:'local:deepseek-r1:8b'})).status,200)
  for(let i=0;i<300&&!claude.length;i++)await delay(10)
  assert.ok(claude.length)
  await call('POST',url+'/mandate',{action:'stop'})
  assert.equal(seen.filter(r=>r.url==='/api/chat').length,0)
})

test('a compatible server that drops part of a long prompt is refused, and a stop ends the request',async t=>{
  const {root,port,call,behavior}=await fixture(t)
  await call('POST','/v1/local-models/add',{kind:'compatible',port,model:'qwen-local'})
  const {completeLocal}=await import(pathToFileURL(join(root,'apps/api/src/local-models.mjs')).href)
  const send=(length,recheck)=>completeLocal({provider:'local:qwen-local',prompt:'word '.repeat(length/5),consent:true,artifactContext:true,recheck})
  await assert.rejects(send(40000))
  behavior.usage=()=>4096
  await assert.rejects(send(40000))
  behavior.usage=body=>body.messages[0].content.length/4
  assert.equal(await send(40000),'Ready')
  await call('POST','/v1/local-models/add',{kind:'ollama',port,model:'deepseek-r1:8b'})
  behavior.chat=()=>undefined
  let checks=0
  await assert.rejects(completeLocal({provider:'local:deepseek-r1:8b',prompt:'Hi',consent:true,recheck:()=>{if(checks++)throw Error('stopped')}}),/stopped/)
})
