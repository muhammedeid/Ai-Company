import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import Fastify from 'fastify'
import {path} from '../scripts/common.mjs'

test('preview skips 999 unavailable contexts and rejects a ticket after a parent changes',async t=>{
  const root=fs.mkdtempSync(path('preview-load-'))
  const app=Fastify()
  t.after(async()=>{
    t.mock.restoreAll()
    syncBuiltinESMExports()
    try{await app.close()}finally{fs.rmSync(root,{recursive:true,force:true})}
  })
  for(const p of ['apps/api/src','scripts','office/company.json','office/agents','office/skills','office/routing.json'])
    fs.cpSync(path(p),join(root,p),{recursive:true})
  fs.mkdirSync(join(root,'office/memory/private'),{recursive:true})

  const tasks=Array.from({length:1000},(_,i)=>({
    id:'T'+(i+1),project:'pilot',owner:'backend-developer',title:'Task '+(i+1),
    status:i?'todo':'waiting',after:i>0&&i<999?['T1']:[],
    ...(!i?{reason:'Awaiting review'}:{})
  }))
  const data={version:1,projects:[{id:'pilot',brief:'Synthetic project'}],tasks}
  // Keep the board entirely in memory, including the simulated concurrent change.
  const boardPath=join(root,'office/memory/private/board.json')
  const stat=fs.lstatSync(join(root,'office/company.json'))
  const {existsSync,lstatSync,readFileSync}=fs
  t.mock.method(fs,'existsSync',p=>p===boardPath||existsSync(p))
  t.mock.method(fs,'lstatSync',(p,...args)=>p===boardPath?stat:lstatSync(p,...args))
  t.mock.method(fs,'readFileSync',(p,...args)=>p===boardPath?JSON.stringify(data):readFileSync(p,...args))
  syncBuiltinESMExports()
  const {registerWorker}=await import(pathToFileURL(join(root,'apps/api/src/worker.mjs')))
  const contexts=[]
  const provider=t.mock.fn(()=>assert.fail('Preview attempted a provider call'))
  const staff=new Map([['backend-developer',{active:true,persona:'Developer',tools:['Write']}]])
  registerWorker(app,{
    check(ok,statusCode=400){if(!ok)throw Object.assign(Error('Invalid request'),{statusCode})},
    tag:value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),
    sensitive:()=>false,occupied:()=>false,executeClaude:provider,transport:provider,
    context(id){
      contexts.push(id)
      return {staff,info:{providers:['sonnet']},room:{events:[]},brief:'Synthetic project',acceptance:'Verify output'}
    }
  })
  const post=(route,payload)=>app.inject({method:'POST',url:'/v1/worker/pilot/'+route,payload})
  const res=await post('preview',{model:'sonnet',limit:1,drafts:false,reuse:false})
  assert.equal(res.statusCode,200,res.statusCode===200?undefined:res.body)
  const {ticket,queue,blocked}=res.json()
  assert.deepEqual(queue.map(x=>x.id),['T1000'])
  assert.equal(blocked.length,999)
  assert.equal(blocked.find(x=>x.id==='T1')?.reason,'waiting')
  assert.equal(blocked.filter(x=>x.reason==='dependencies').length,998)
  assert.deepEqual(contexts,['T1000'])
  tasks[0].reason='New review requested'
  assert.equal((await post('start',{ticket,consent:true})).statusCode,412)
  assert.deepEqual(contexts,['T1000','T1000'])
  assert.equal(provider.mock.callCount(),0)
})
