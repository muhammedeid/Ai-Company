import assert from 'node:assert/strict'
import test from 'node:test'
import { route } from './gateway.mjs'

const host='office.internal:8443'
const post=['Host',host,'Content-Length','2','Content-Type','application/json']
const origin=['Origin','https://'+host]
function check(rawHeaders,method='POST',url='/session',authorized=true,servername='office.internal') {
  return route({rawHeaders,method,url,socket:{authorized,servername}})
}
test('authenticate and check exact authority before rewriting',()=>{
  const ok=[...post,...origin]
  assert.equal(check(ok,'POST','/session',false),null)
  assert.equal(check(ok,'POST','/session',true,'elsewhere'),null)
  for (const headers of [post,[...post,'Origin','null'],[...post,'Origin','https://'+host+'.other'],
    [...post,'Origin','http://'+host],['Host','wrong',...origin,...post.slice(2)],
    [...ok,...origin],[...ok,'host',host],[...ok,'Transfer-Encoding','chunked']]) {
    assert.equal(check(headers),null)
  }
  assert.equal(check(ok).headers.origin,'http://127.0.0.1:4317')
})
test('keep API headers, discard gateway credentials and forwarding hints',()=>{
  const request=check([...post,...origin,'If-Match','tag','Authorization','fixture','Cookie','omit',
    'X-Forwarded-Host','ignored'],'PATCH','/v1/board')
  assert.equal(request.headers.host,'127.0.0.1:4317')
  assert.equal(request.headers.authorization,'fixture')
  assert.equal(request.headers['if-match'],'tag')
  assert.equal(request.headers.cookie,undefined)
  assert.equal(request.headers['x-forwarded-host'],undefined)
  assert.equal(check([...post,...origin,'Authorization','a','authorization','b']),null)
})
test('allow originless page reads, reject ambiguous targets',()=>{
  const h=['host',host]
  assert.equal(check(h,'GET','/').headers.origin,undefined)
  for(const path of ['//other','https://other','/v1/?x','/a\\b']) assert.equal(check(h,'GET',path),null)
})

test('public DNS setting only selects one exact HTTPS authority on 443', async()=>{
  const { endpoint }=await import('./gateway.mjs')
  for(const name of ['',null,'localhost','1.2.3.4','*.example.org','a..org','-bad.org','bad-.org',
    'https://office.example.org','office.example.org:443','office.example.org/','office.example.org.',
    'name@office.example.org','Office.example.org','a'.repeat(64)+'.org','a.'.repeat(127)+'org']) {
    assert.throws(()=>endpoint(name),/OFFICE_PUBLIC_HOST/)
  }
  const name='office.example.org'
  const site=endpoint(name)
  const lookup=(method,authority=name,source='https://'+name,servername=name,authorized=true)=>{
    const rawHeaders=['Host',authority]
    if(method!=='GET') rawHeaders.push('Content-Length','2','Content-Type','application/json')
    if(source) rawHeaders.push('Origin',source)
    return route({rawHeaders,method,url:method==='GET'?'/':'/v1/board',socket:{authorized,servername}},site)
  }
  assert.equal(lookup('GET',name,null).headers.host,'127.0.0.1:4317')
  for(const method of ['POST','PATCH']){
    assert.equal(lookup(method).headers.origin,'http://127.0.0.1:4317')
    assert.equal(lookup(method,name,null),null)
    assert.equal(lookup(method,name,'https://'+host),null)
    assert.equal(lookup(method,host),null)
    assert.equal(lookup(method,name,undefined,'office.internal'),null)
    assert.equal(lookup(method,name,undefined,name,false),null)
  }
  for(const method of ['PUT','DELETE','OPTIONS','CONNECT']) assert.equal(lookup(method),null)
})
