import {describe,it} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {path} from '../scripts/common.mjs'
import {findBrowser,photograph} from '../apps/api/src/camera.mjs'
import {openSite} from '../apps/api/src/browser.mjs'
import {tryPages} from '../apps/api/src/visitor.mjs'

const fixture=name=>readFileSync(path('tests/fixtures/visitor/'+name),'utf8')
const page=content=>[{path:'index.html',content}]
// A busy test computer gets more time than a delivery does.
async function visit(files,options={},change=site=>site){
  const site=change(await openSite({files,limit:200000})),faults=[],hints=[],moments=[]
  try{
    const tried=await tryPages({site,files,pages:['index.html'],pace:3,fault:(p,view,text)=>faults.push(text),hint:(p,view,text)=>hints.push(text),keep:async(tab,p,view,slot,about,name)=>moments.push([view,slot,name]),...options})
    return {tried,faults,hints,moments}
  }finally{await site.close()}
}
// Every expected line is there, and nothing else is.
function exactly(lines,patterns){
  for(const pattern of patterns)assert.equal(lines.filter(line=>pattern.test(line)).length,1,pattern+' in\n'+lines.join('\n'))
  assert.equal(lines.length,patterns.length,lines.join('\n'))
}

describe('the Office uses a page like a visitor',{skip:!findBrowser(),concurrency:3},()=>{
  it('finds each planted fault, and tells it once',async()=>{
    const {tried,faults,hints,moments}=await visit([...page(fixture('faults.html')),{path:'part.js',content:'document.body.dataset.ready=1'}])
    exactly(faults,[
      /^"Export" \(button#export\) does nothing when it is pressed$/,
      /^pressing "Load" \(button#load\): script error: ReferenceError: missing is not defined/,
      /^pressing "Compare" \(button#compare\) makes the page \d+px wider than the screen because of div\.wide$/,
      /^"Order now" \(button#order\) cannot be pressed, because div\.veil lies over it$/,
      /shows "NaN" in p#out$/,
      /^typing "0" in "Target" \(input#target\) and pressing "Work out" \(button#go\) shows "Infinity" in p#out$/,
      /^"Menu" \(button#menu\) says that it opens something, but nothing appears$/,
      /^the link "Team" \(a\) leads to #nowhere, which is not on the page$/,
      /^"Open Monday" \(div#day\) works with a mouse only/,
      /^"Show more" \(span#more\) does not react to the Enter or Space key$/,
      /^with reduced motion these words never appear: h2\.reveal "Prices from ten"$/,
      /^opened from disk, without a server: a script does not run/
    ])
    exactly(hints,[/lead nowhere yet: "Privacy"/,/"About" \(a\) leads to about\.html/,/no visible sign.*"Quiet"/,/does not stop at: "Send"/])
    assert.deepEqual([tried.desktop,tried.phone,tried.disk,tried.motion],[{controls:11,fields:1,left:0},{controls:11,fields:1,left:0},true,true])
    assert.ok(moments.some(m=>m.join()==='desktop,u1,Work out'))
  })
  // A false report makes the owner pay for another request, so this page collects what only looks wrong.
  it('says nothing about a page that works',async()=>{
    const {tried,faults,hints,moments}=await visit(page(fixture('sound.html')))
    assert.deepEqual([faults,hints],[[],[]])
    assert.ok(tried.desktop.controls>=28&&tried.phone.controls>=28&&tried.keyboard>=35,JSON.stringify(tried))
    assert.deepEqual([tried.desktop.left,tried.phone.left,tried.cut],[0,0,undefined])
    for(const moment of ['desktop,u1,Work out','phone,u1,Work out','desktop,u2,Ask us'])assert.ok(moments.some(m=>m.join()===moment),moment+' in '+JSON.stringify(moments))
    // Nothing that the page offers for download reaches the owner's folder.
    for(const name of ['office-visitor-plan.txt','office-visitor-list.txt'])assert.equal(existsSync(join(homedir(),'Downloads',name)),false)
  })
  it('names the press that freezes a page and goes on with the others',async()=>{
    const {tried,faults}=await visit(page('<!doctype html><title>x</title><button id="count">Count</button><button id="idle">Idle</button><script>count.onclick=()=>{for(;;);}</script>'),{patience:2500})
    exactly(faults,[/^pressing "Count" \(button#count\) freezes the page$/,/^"Idle" \(button#idle\) does nothing/])
    assert.equal(tried.cut,undefined)
  })
  it('knows what a page misses when it is opened from a folder, unless it needs a server',async()=>{
    const files=[...page('<!doctype html><title>x</title><link rel="stylesheet" href="/css/site.css"><h1>Rooted</h1>'),{path:'css/site.css',content:'h1{color:red}'}]
    const rooted=await visit(files)
    exactly(rooted.faults,[/^opened from disk, without a server: missing file: .*css\/site\.css\. Use a path that starts from the page/])
    const served=await visit(files,{disk:false})
    assert.deepEqual([served.faults,served.tried.disk],[[],undefined])
  })
  it('reads an address with a lone percent sign, and counts only the fields that it filled',async()=>{
    const {tried,faults}=await visit([...page('<!doctype html><title>x</title><a href="100%.html">All of it</a><img src="/part%.svg" alt=""><form onsubmit="return false"><input id="n"><input type="checkbox" id="also"></form><button id="idle">Idle</button>'),
      {path:'100%.html',content:'<h1>All</h1>'},{path:'part%.svg',content:'<svg xmlns="http://www.w3.org/2000/svg"/>'}])
    exactly(faults,[/^"Idle" \(button#idle\) does nothing/,/^opened from disk, without a server: missing file: \/part%\.svg\. Use a path/])
    assert.deepEqual([tried.desktop.fields,tried.phone.fields,tried.cut],[1,1,undefined])
  })
  it('shows a page with its movement, also on a computer that asks for less of it',{skip:process.platform==='win32'&&'The stand-in browser is a POSIX script'},async t=>{
    const folder=mkdtempSync(path('visitor-calm-')),browser=join(folder,'chrome')
    t.after(()=>rmSync(folder,{recursive:true,force:true}))
    writeFileSync(browser,'#!/bin/sh\nexec "'+findBrowser()+'" --force-prefers-reduced-motion "$@"\n',{mode:0o755})
    const site=await openSite({files:page('<!doctype html><title>x</title>'),browser})
    try{
      const tab=await site.tab({width:400,height:300})
      await tab.open('index.html')
      assert.equal(await tab.value("matchMedia('(prefers-reduced-motion: reduce)').matches"),false)
    }finally{await site.close()}
  })
  it('says that a part was not tried when its own helper breaks off',async()=>{
    const breaks=[(ask,method,params)=>ask(method,{...params,expression:'missing()'}),()=>Promise.reject(Object.assign(Error('camera'),{answered:true}))]
    for(const seen of await Promise.all(breaks.map(change=>visit(page('<!doctype html><title>x</title><button id="idle">Idle</button>'),{},site=>({...site,async tab(...all){
      const tab=await site.tab(...all),{ask}=tab
      tab.ask=(method,params,...rest)=>params?.expression?.startsWith('office.list(')?change(ask,method,params):ask(method,params,...rest)
      return tab
    }})))))assert.deepEqual([seen.faults,seen.tried.desktop.controls,seen.tried.cut],[[],0,true])
  })
  it('keeps a page that is opened from disk away from other programs on this computer',async()=>{
    let calls=0
    const other=createServer(socket=>{calls++;socket.destroy()})
    await new Promise(done=>other.listen(0,'127.0.0.1',done))
    const at='127.0.0.1:'+other.address().port
    try{
      const {tried}=await visit(page(`<!doctype html><title>x</title><h1>Plan</h1><script>
        const all=[()=>new WebSocket('ws://${at}/'),()=>fetch('http://${at}/',{mode:'no-cors'}).catch(()=>{}),()=>{new Image().src='http://${at}/'},
          ()=>new Worker(URL.createObjectURL(new Blob(["new WebSocket('ws://${at}/');fetch('http://${at}/',{mode:'no-cors'}).catch(()=>{})"])))]
        for(const go of all)try{go()}catch{}</script>`))
      assert.deepEqual([tried.disk,calls],[true,0])
    }finally{other.close()}
  })
  it('works beside the camera and keeps pictures of what a press opened',async t=>{
    const out=mkdtempSync(path('visitor-shots-'))
    t.after(()=>rmSync(out,{recursive:true,force:true}))
    const files=[...page('<!doctype html><title>x</title><meta name="viewport" content="width=device-width"><h1>Rooms</h1><button id="idle">Idle</button><button id="open">Open</button><nav id="menu" hidden><p style="height:300px">All rooms</p></nav><script>open=undefined;document.getElementById("open").onclick=()=>{menu.hidden=!menu.hidden}</script>'),
      {path:'second.html',content:'<!doctype html><title>y</title><h1>Second</h1>'}]
    const seen=await photograph({files,pages:['index.html','second.html'],out,use:true})
    assert.deepEqual(seen.findings,[])
    exactly(seen.faults,[/^index\.html \((desktop|phone)\): "Idle" \(button#idle\) does nothing when it is pressed$/])
    assert.deepEqual(seen.pictures.filter(p=>/-u\d/.test(p.name)).map(p=>[p.name,p.by]),[['1-desktop-u2.jpg','Open'],['1-phone-u2.jpg','Open']])
    assert.ok(seen.pictures.every(p=>existsSync(join(out,p.name))))
    assert.deepEqual(seen.pictures.map(p=>p.name),seen.pictures.map(p=>p.name).sort())
    // The camera alone presses nothing. The owner's own examples are opened this way.
    const quiet=await photograph({files,pages:['index.html'],out})
    assert.deepEqual([quiet.faults,quiet.tried,quiet.pictures.some(p=>/-u\d/.test(p.name))],[undefined,undefined,false])
  })
  it('tells about a page that never finishes opening',async t=>{
    const out=mkdtempSync(path('visitor-stuck-'))
    t.after(()=>rmSync(out,{recursive:true,force:true}))
    const seen=await photograph({files:page('<!doctype html><title>x</title><h1>Stuck</h1><script>for(;;);</script>'),pages:['index.html'],out,use:true})
    assert.deepEqual(seen.findings,['index.html (desktop): the page freezes while it opens, so nothing of it can be seen'])
    assert.deepEqual([seen.faults,seen.pictures],[[],[]])
  })
})
