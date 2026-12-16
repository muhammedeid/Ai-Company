import {cpSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {path} from './common.mjs'

const rounds=Number(process.argv[2]??12)
assert.ok(Number.isInteger(rounds)&&rounds>=3&&rounds<=100)
const root=mkdtempSync(path('office-load-'))
const local=p=>join(root,p)
const load=p=>import(pathToFileURL(local(p)))
let api
const mb=n=>Math.round(n/104857.6)/10
const ms=n=>Math.round(n*10)/10
const sample=()=>{global.gc?.();return mb(process.memoryUsage().heapUsed)}
async function measure(fn,count){
  await fn()
  const values=[]
  for(let i=0;i<count;i++){
    const start=performance.now()
    await fn()
    values.push(performance.now()-start)
  }
  values.sort((a,b)=>a-b)
  return {count,medianMs:ms(values[Math.floor(count/2)]),p95Ms:ms(values[Math.ceil(count*.95)-1]),maxMs:ms(values.at(-1))}
}
try{
  for(const p of ['apps/api/src','scripts','office/agents','office/skills','office/templates','office/routing.json','office/company.json','packages/memory'])
    cpSync(path(p),local(p),{recursive:true})
  mkdirSync(local('office/board'))
  mkdirSync(local('office/memory/private'),{recursive:true})
  const key=randomBytes(32).toString('hex')
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+key}
  delete process.env.AI_COMPANY_ENABLE_CLAUDE
  process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  let providers=0
  const deny=()=>{providers++;throw Error('Provider dispatch forbidden')}
  const {buildApi}=await load('apps/api/src/server.mjs')
  const {priorities}=await load('scripts/priorities.mjs')
  const {team}=await load('scripts/team.mjs')
  const roles=team()
  const open=async()=>{
    api=buildApi({token:key,transport:deny,executeClaude:deny})
    await api.ready()
  }
  const request=async(url,payload)=>{
    const r=await api.inject({url,headers,method:payload?'POST':'GET',payload})
    assert.equal(r.statusCode,200)
    return r
  }
  const list=()=>request('/v1/board')
  await open()
  for(const size of [100,1000]){
    const projects=Array.from({length:size/25},(_,i)=>({id:'load-'+i,brief:'Synthetic build status'}))
    const tasks=Array.from({length:size},(_,i)=>{
      const slot=i%25
      const status=slot<10?'done':slot===10?'waiting':'todo'
      return {project:projects[Math.floor(i/25)].id,id:'T'+(i+1),title:'Synthetic task '+i,
        status,after:slot&&slot!==24?['T'+i]:[],owner:'backend-developer',
        route:'instinct',modelId:'instinct',acceptance:'Fixture',rationale:'Load test',
        ...(status==='done'?{result:'Synthetic evidence'}:status==='waiting'?{reason:'Hold'}:{})}
    })
    const data={version:1,tasks,projects}
    writeFileSync(local('office/memory/private/board.json'),JSON.stringify(data))
    const before=await list()
    assert.deepEqual(before.json().tasks,tasks)
    const preview=async()=>{
      const reply=await request('/v1/worker/load-0/preview',{model:'planned',limit:2,reuse:false,drafts:false})
      const {queue,blocked}=reply.json()
      assert.deepEqual(queue.map(t=>t.id),['T25'])
      assert.equal(blocked.filter(t=>t.reason==='dependencies').length,13)
      assert.equal(blocked.filter(t=>t.reason==='waiting').length,1)
    }
    const rank=()=>assert.equal(priorities(data,'load-0',roles,2).ranked.filter(t=>t.state==='ready').length,1)
    const board=await measure(list,rounds)
    const priority=await measure(rank,100)
    const worker=await measure(preview,rounds)
    const burst=async()=>Promise.all(Array.from({length:4},async()=>{
      const r=await list()
      assert.equal(r.headers.etag,before.headers.etag)
      assert.equal(r.body,before.body)
    }))
    const heap=[sample()]
    for(let i=0;i<3;i++){await burst();heap.push(sample())}
    await api.close()
    await open()
    assert.equal((await list()).body,before.body)
    assert.equal(providers,0)
    console.log(JSON.stringify({node:process.version,size,projects:projects.length,board,priority,worker,
      heapMiB:heap,explicitGC:!!global.gc,rssMiB:mb(process.memoryUsage().rss),restart:true,providers}))
  }
}finally{
  try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
}
