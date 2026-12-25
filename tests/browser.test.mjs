import test from 'node:test'
import assert from 'node:assert/strict'
import fs,{mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'
import {clearFolder} from '../apps/api/src/artifacts.mjs'
import {findBrowser,openSite,screens,within} from '../apps/api/src/browser.mjs'

test('a page is blamed only when it does not answer, not when the Office stood still',async()=>{
  await assert.rejects(within(new Promise(()=>{}),20),/frozen/)
  await assert.rejects(within(Promise.reject(Error('gone')),20),/gone/)
  assert.equal(await within(delay(5,'here'),500),'here')
  // The answer and the time limit are both due when the Office continues.
  const answer=within(delay(60,'here'),50),until=performance.now()+150
  while(performance.now()<until);
  assert.equal(await answer,'here')
})

test('a temporary folder that is still in use is tried again, and others work on meanwhile',async()=>{
  let tries=0,beats=0
  const beat=setInterval(()=>beats++,10)
  await clearFolder('x',async()=>{if(++tries<3)throw Error('EBUSY')})
  clearInterval(beat)
  assert.equal(tries,3)
  assert.ok(beats>=5,beats+' beats')
  // What cannot be deleted stays, and nothing fails because of it.
  tries=0
  await clearFolder('x',async()=>{tries++;throw Error('EBUSY')})
  assert.equal(tries,6)
})

test('a browser that closes leaves nothing behind and holds up nobody',{skip:!findBrowser()},async t=>{
  const own=mkdtempSync(path('browser-test-')),names=['TMPDIR','TEMP','TMP'],before=names.map(n=>process.env[n])
  t.after(()=>{names.forEach((n,i)=>before[i]===undefined?delete process.env[n]:process.env[n]=before[i]);rmSync(own,{recursive:true,force:true})})
  for(const n of names)process.env[n]=own
  const files=[{path:'index.html',content:'<!doctype html><title>x</title><h1>Hello</h1>'}]
  let last=performance.now(),longest=0
  const beat=setInterval(()=>{const now=performance.now();longest=Math.max(longest,now-last);last=now},10)
  t.after(()=>clearInterval(beat))
  // One closes in the usual way, and one is stopped in the middle of its work, as a cancelled task does.
  for(let i=0;i<4;i++){
    const stop=new AbortController(),[one,other]=await Promise.all([openSite({files,signal:i%2?stop.signal:undefined}),openSite({files})])
    try{
      const [tab,page]=await Promise.all([one.tab(screens.desktop),other.tab(screens.phone)])
      await Promise.all([tab.open('index.html'),page.open('index.html')])
      longest=0;last=performance.now()
      stop.abort()
      const closing=one.close()
      assert.equal(await page.value('document.querySelector("h1").textContent'),'Hello')
      await closing
      assert.ok(longest<2000,'the Office answered nobody for '+Math.round(longest)+' ms')
    }finally{await one.close();await other.close()}
  }
  assert.deepEqual(readdirSync(own).filter(n=>n.startsWith('office-')),[],join(own,'*'))
})

test('a browser folder that is still held is deleted later, and never with a call that stops the Office',{skip:!findBrowser()},async t=>{
  const real={rm:fs.promises.rm,rmSync:fs.rmSync},ours=place=>String(place).includes('office-camera-')
  let tries=0,stops=0
  t.after(()=>{fs.promises.rm=real.rm;fs.rmSync=real.rmSync;syncBuiltinESMExports()})
  fs.promises.rm=async(place,options)=>{
    if(ours(place)&&++tries<3)throw Object.assign(Error('held'),{code:'EBUSY'})
    return real.rm(place,options)
  }
  fs.rmSync=(place,options)=>{if(ours(place))stops++;return real.rmSync(place,options)}
  syncBuiltinESMExports()
  const site=await openSite({files:[{path:'index.html',content:'<!doctype html><title>x</title><h1>Hello</h1>'}]})
  await site.close()
  assert.deepEqual({tries,stops},{tries:3,stops:0})
})
