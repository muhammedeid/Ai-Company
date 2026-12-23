import http from 'node:http'
import {existsSync} from 'node:fs'
import {change,json,path} from '../../../scripts/common.mjs'
import {directory} from './artifacts.mjs'

// Models the owner runs on this computer. Requests go to 127.0.0.1 only, so no address or key is stored.
const file='office/memory/private/local-models.json'
const kinds=['ollama','compatible']
const most=12
const reserved=[4317,8000]
const modelName=value=>typeof value==='string'&&/^[a-zA-Z0-9][\w.:/-]{0,99}$/.test(value)
const portNumber=value=>Number.isInteger(value)&&value>=1024&&value<=65535&&!reserved.includes(value)
const broken=()=>{throw Error('Local model unavailable')}

export function localModels(){
  if(!existsSync(path(file)))return []
  const rows=json(file).models
  return Array.isArray(rows)?rows.filter(row=>kinds.includes(row?.kind)&&portNumber(row.port)&&modelName(row.model)):[]
}
export const localProviders=()=>localModels().map(row=>'local:'+row.model)

// Plain HTTP without a header timeout: a model on a CPU can take minutes before the first word.
function call(port,method,url,{body,timeout=5000,limit=1048576,signal}={}){
  return new Promise((resolve,reject)=>{
    const data=body===undefined?undefined:JSON.stringify(body)
    const req=http.request({host:'127.0.0.1',port,method,path:url,agent:false,
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout),
      headers:data===undefined?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}},res=>{
      const chunks=[]
      let size=0
      res.on('error',reject)
      res.on('data',chunk=>{
        size+=chunk.length
        if(size>limit)req.destroy(Error('Reply too large'))
        else chunks.push(chunk)
      })
      res.on('end',()=>res.statusCode===200?resolve(Buffer.concat(chunks).toString('utf8')):reject(Error('Local service answered '+res.statusCode)))
    })
    req.on('error',reject)
    req.end(data)
  })
}

export async function findModels({kind,port}){
  if(kind==='ollama'){
    const {models}=JSON.parse(await call(port,'GET','/api/tags'))
    if(!Array.isArray(models))broken()
    // Ollama can list models that run on its own servers. Those leave this computer.
    return models.filter(m=>modelName(m?.name)).map(m=>({model:m.name,cloud:!!m.remote_host||/[:-]cloud$/.test(m.name),
      ...(Number.isFinite(m.size)&&!m.remote_host?{size:m.size}:{})})).slice(0,100)
  }
  const {data}=JSON.parse(await call(port,'GET','/v1/models'))
  if(!Array.isArray(data))broken()
  return data.filter(m=>modelName(m?.id)).map(m=>({model:m.id,cloud:false})).slice(0,100)
}

// Room for the prompt and the reply. Few sizes, because Ollama reloads the model when this changes.
const contextFor=prompt=>[8192,16384,32768].find(size=>prompt.length/2+4096<=size)??32768

async function generate({kind,port,model},prompt,timeout,signal){
  const messages=[{role:'user',content:prompt}]
  let text=''
  if(kind==='ollama'){
    // Without truncate:false Ollama silently drops the start of a prompt that does not fit.
    const raw=await call(port,'POST','/api/chat',{timeout,signal,limit:16*1048576,
      body:{model,messages,stream:true,truncate:false,shift:false,options:{num_ctx:contextFor(prompt)}}})
    const rows=raw.trim().split('\n').map(line=>JSON.parse(line))
    const last=rows.at(-1)
    if(rows.some(row=>row.error||row.message?.tool_calls?.length)||last?.done!==true||last.done_reason&&last.done_reason!=='stop')broken()
    text=rows.map(row=>row.message?.content??'').join('')
  }else{
    const {choices,usage}=JSON.parse(await call(port,'POST','/v1/chat/completions',{timeout,signal,limit:4*1048576,body:{model,messages,stream:false}}))
    // These servers may drop part of a long prompt without an error. Too few counted tokens reveal that.
    const read=usage?.prompt_tokens
    if(Number.isFinite(read)?read<prompt.length/6:prompt.length>12000)broken()
    const choice=choices?.[0]
    if(choice?.message?.tool_calls?.length||choice?.finish_reason&&choice.finish_reason!=='stop'||typeof choice?.message?.content!=='string')broken()
    text=choice.message.content
  }
  // Reasoning models may print their thinking before the answer.
  const reply=text.replace(/^\s*<think>[\s\S]*?<\/think>/i,'').trim()
  // An unreadable reply counts as a failed attempt, so the work can move to another provider.
  if(!reply||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd\p{Cs}]/u.test(reply))broken()
  return reply
}

export async function completeLocal({provider,prompt,consent,recheck=()=>{},artifactContext=false}){
  const entry=localModels().find(row=>'local:'+row.model===provider)
  if(!entry||consent!==true||typeof prompt!=='string'||!prompt.trim()||prompt.length>(artifactContext?48000:8000))broken()
  recheck()
  // A stop or a changed task ends the request instead of leaving the Office busy.
  const control=new AbortController()
  const watch=setInterval(()=>{try{recheck()}catch{control.abort()}},2000)
  let text
  try{text=await generate(entry,prompt,600000,control.signal)}catch(error){if(control.signal.aborted)recheck();throw error}finally{clearInterval(watch)}
  if(text.length>(artifactContext?48000:8000))broken()
  recheck()
  return text
}

export async function checkLocal(){
  try{
    const rows=localModels()
    for(const [kind,port] of new Map(rows.map(r=>[r.kind+r.port,[r.kind,r.port]])).values()){
      const found=await findModels({kind,port})
      if(!rows.filter(r=>r.kind===kind&&r.port===port).every(r=>found.some(f=>f.model===r.model)))return 'local-missing'
    }
    return 'selectable'
  }catch{return 'local-offline'}
}

export function registerLocalModels(app,{check,safe}){
  let busy=false
  const base='/v1/local-models'
  const fields=(body,...keys)=>check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).sort().join()===keys.sort().join())
  const list=()=>({models:localModels()})
  const source=body=>{
    check(kinds.includes(body.kind)&&portNumber(body.port))
    return {kind:body.kind,port:body.port}
  }
  const search=async from=>{
    check(!busy,409)
    busy=true
    try{return await findModels(from)}catch{check(false,502)}finally{busy=false}
  }
  const save=update=>{
    directory(['office','memory','private'])
    change(file,data=>{data.models=update(Array.isArray(data.models)?data.models:[])},{version:1,models:[]})
    return list()
  }
  app.get(base,list)
  app.post(base+'/find',async req=>{
    fields(req.body,'kind','port')
    return {found:await search(source(req.body))}
  })
  app.post(base+'/add',async req=>{
    fields(req.body,'kind','model','port')
    const from=source(req.body),{model}=req.body
    check(modelName(model))
    const found=(await search(from)).find(m=>m.model===model)
    check(found,404)
    return save(rows=>{
      check(rows.length<most&&!rows.some(r=>r.model===model),409)
      return [...rows,{...from,model,cloud:found.cloud}]
    })
  })
  app.post(base+'/remove',req=>{
    fields(req.body,'model')
    return save(rows=>{
      check(rows.some(r=>r.model===req.body.model),404)
      return rows.filter(r=>r.model!==req.body.model)
    })
  })
  // One fixed sentence. It shows whether the model answers and how long it takes here.
  app.post(base+'/test',async req=>{
    fields(req.body,'model')
    const entry=localModels().find(r=>r.model===req.body.model)
    check(entry,404)
    check(!busy,409)
    busy=true
    const start=performance.now()
    try{
      const reply=await generate(entry,'Reply with one short sentence that says you are ready.',180000)
      return {ms:Math.round(performance.now()-start),reply:safe(reply)?reply.replace(/\s+/g,' ').trim().slice(0,200):''}
    }catch{check(false,502)}finally{busy=false}
  })
}
