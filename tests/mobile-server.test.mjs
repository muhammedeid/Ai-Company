import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildOffice } from '../apps/api/src/office.mjs'

const host='127.0.0.1:4317'
const files=[
  ['manifest.webmanifest','application/manifest+json','{}'],
  ['sw.js','text/javascript','/* worker */'],
  ['offline.html','text/html','<head></head><main>Offline</main>'],
  ['icon-192.png','image/png',Buffer.from([137,80,78,71,255])],
  ['icon-512.png','image/png',Buffer.from([137,80,78,71,128])]
]
async function fixture(t) {
  const dist=mkdtempSync(join(tmpdir(),'mobile-office-'))
  t.after(()=>rmSync(dist,{recursive:true,force:true}))
  mkdirSync(join(dist,'assets'))
  writeFileSync(join(dist,'index.html'),'<head></head><main>Office</main>')
  writeFileSync(join(dist,'private.js'),'hidden')
  for(const [name,,body] of files)writeFileSync(join(dist,name),body)
  const app=buildOffice({dist,showCode(){}})
  t.after(()=>app.close())
  await app.ready()
  return (url,headers={},method='GET')=>app.inject({method,url,headers:{host,...headers}})
}

test('mobile assets have exact MIME and bytes, only main document gets a nonce',async t=>{
  const send=await fixture(t)
  for(const [name,type,body] of files){
    const response=await send('/'+name)
    assert.equal(response.statusCode,200)
    assert.equal(response.headers['content-type'].split(';')[0],type)
    assert.equal(response.headers['cache-control'],'no-store')
    assert.deepEqual(response.rawPayload,Buffer.from(body))
    assert.doesNotMatch(response.headers['content-security-policy'],/nonce-/)
    if(name==='offline.html')assert.match(response.headers['content-security-policy'],/script-src 'none'/)
  }
  const main=await send('/')
  assert.match(main.headers['content-security-policy'],/manifest-src 'self'/)
  assert.match(main.headers['content-security-policy'],/worker-src 'self'/)
  assert.match(main.headers['content-security-policy'],/nonce-/)
  assert.match(main.body,/preview-style/)
})

test('PWA serving preserves origin, host, method and API restrictions',async t=>{
  const send=await fixture(t)
  for(const url of ['/manifest.webmanifest?x=1','/sw.js.map','/private.js','/icon-128.png','/SW.js']){
    assert.equal((await send(url)).statusCode,404)
  }
  assert.equal((await send('/sw.js',{},'POST')).statusCode,404)
  assert.equal((await send('/sw.js',{host:'localhost:4317'})).statusCode,403)
  assert.equal((await send('/sw.js',{origin:'https://external.invalid'})).statusCode,403)
  assert.equal((await send('/v1/company')).statusCode,401)
})
