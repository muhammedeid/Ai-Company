import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {monitor} from './connection.ts'

const file=name=>readFileSync(new URL('../../public/'+name,import.meta.url))
const origin='https://office.example.invalid'

test('install resources match manifest and home scope',()=>{
  const manifest=JSON.parse(file('manifest.webmanifest'))
  assert.equal(manifest.start_url,'/')
  assert.equal(manifest.scope,'/')
  assert.equal(manifest.display,'standalone')
  assert.deepEqual(manifest.icons.map(x=>x.sizes),['192x192','512x512'])
  for(const icon of manifest.icons){
    const png=file(icon.src.slice(1))
    assert.equal(png.toString('ascii',1,4),'PNG')
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes)
  }
})

test('offline fallback never stores live pages, private requests or writes',async()=>{
  const handlers={},stored=new Map()
  const self={location:{origin},addEventListener:(key,fn)=>{handlers[key]=fn}}
  const caches={open:async()=>({put:(key,res)=>stored.set(key,res),match:key=>stored.get(key)})}
  const fetch=async(path,opts)=>{
    if(typeof path!=='string')throw Error('Network disconnected')
    assert.equal(opts.credentials,'omit')
    return new Response(file(path.slice(1)),{headers:{'Content-Type':path.endsWith('png')?'image/png':'text/html; charset=utf-8'}})
  }
  vm.runInNewContext(file('sw.js').toString(),{self,caches,fetch,URL})
  let ready
  handlers.install({waitUntil:promise=>{ready=promise}})
  await ready
  assert.deepEqual([...stored.keys()].sort(),['/icon-192.png','/icon-512.png','/offline.html'])
  function dispatch(path,overrides={}){
    let response
    handlers.fetch({request:{url:new URL(path,origin).href,method:'GET',mode:'navigate',headers:new Headers(),...overrides},
      respondWith:value=>{response=value}})
    return response
  }
  for(const path of ['/session','/v1/approvals','/v1/company','/v1/worker/a','/?code=ignored','https://other.invalid/'])
    assert.equal(dispatch(path),undefined)
  for(const method of ['POST','PATCH','PUT','DELETE'])assert.equal(dispatch('/',{method}),undefined)
  assert.equal(dispatch('/',{headers:new Headers({Authorization:'test'})}),undefined)
  assert.equal(dispatch('/',{mode:'cors'}),undefined)
  assert.equal(await dispatch('/'),stored.get('/offline.html'))
  assert.equal(stored.size,3)
})

test('two taps share one probe and a late response cannot unlock a disconnected office',async()=>{
  let resolve,count=0
  const states=[]
  const control=monitor({online:()=>true,probe:()=>new Promise(r=>{count++;resolve=r}),render:(...s)=>states.push(s)})
  control.lost()
  const first=control.retry()
  await control.retry()
  assert.equal(count,1)
  control.lost()
  resolve(true)
  await first
  assert.deepEqual(states.at(-1),[true,false])
  for(const ok of [false,true]){
    const next=control.retry()
    resolve(ok)
    await next
    assert.deepEqual(states.at(-1),[!ok,false])
  }
})
