import test from 'node:test'
import assert from 'node:assert/strict'
import {pagePreviews} from '../apps/api/src/page-preview.mjs'

const origin='http://127.0.0.1:4317'
const files={'src/page.html':'<!doctype html><html><head lang="en"><link rel="stylesheet" href="page.css"></head><body>Hi</body></html>',
  'src/page.css':'body{color:red}','src/data.sql':'select 1'}
const entry={id:'T001',folder:'projects/lunch/generated/T001-x',files:Object.keys(files).map(path=>({path}))}
const make=(extra={})=>pagePreviews({origin,read:(_,e,i)=>files[e.files[i].path],...extra})

test('a delivered page is served with its own files inside a sandbox',()=>{
  const pages=make(),url=pages.create('lunch',entry,0)
  assert.match(url,/^\/preview\/[a-f0-9-]{36}\/src\/page\.html$/)
  const page=pages.serve(url+'?state=empty')
  assert.match(page.type,/^text\/html/)
  assert.ok(page.body.startsWith('<!doctype html><html><head lang="en"><script>'))
  assert.ok(page.body.endsWith('</head><body>Hi</body></html>'))
  const policy=page.headers['Content-Security-Policy'],base=origin+url.slice(0,url.indexOf('/src'))+'/'
  assert.match(policy,/default-src 'none'/)
  assert.match(policy,/sandbox allow-scripts allow-forms$/)
  assert.ok(!policy.includes('allow-same-origin')&&!policy.includes("'self'"))
  // Every address it may load from is inside this one delivery.
  assert.ok(policy.match(/https?:\S+/g).every(x=>x.replace(/;$/,'')===base||x.replace(/;$/,'')===origin))
  assert.equal(policy.split(origin+';').length,2)
  assert.equal(pages.serve(url.replace('page.html','page.css')).body,'body{color:red}')
})

test('only listed web files of an open preview are reachable',()=>{
  let clock=0
  const pages=make({now:()=>clock,most:2}),url=pages.create('lunch',entry,0),base=url.replace('src/page.html','')
  assert.equal(pages.create('lunch',entry,1),'')
  for(const path of ['src/other.html','../../office/company.json','src/%2e%2e/page.html','src/data.sql','src//page.html',''])
    assert.equal(pages.serve(base+path),undefined,path)
  assert.equal(pages.serve('/preview/00000000-0000-0000-0000-000000000000/src/page.html'),undefined)
  const broken=pagePreviews({origin,read(){throw Error('modified')}})
  assert.equal(broken.serve(broken.create('lunch',entry,0)),undefined)
  clock=31*60000
  assert.equal(pages.serve(url),undefined)
  const first=pages.create('lunch',entry,0)
  pages.create('lunch',entry,0);pages.create('lunch',entry,0)
  assert.equal(pages.serve(first),undefined)
})
