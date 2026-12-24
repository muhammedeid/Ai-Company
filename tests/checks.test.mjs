import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {path} from '../scripts/common.mjs'
import {diagnose} from '../scripts/ci-diagnostics.mjs'
import {checkId,failed,needsBuild,sentence,tryChecks} from '../apps/api/src/checks.mjs'
import {findBrowser} from '../apps/api/src/browser.mjs'
import {measured,measuredRule,ranRule} from '../apps/api/src/workshop-rules.mjs'

const browser=findBrowser()
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Prices</title><link rel="icon" href="data:,"></head><body>
<input id="n" type="number"><select id="kind"><option value="1">One</option><option value="2">Two</option></select>
<button id="go">Go</button><button id="off" disabled>Off</button><button id="hang">Hang</button><button id="late">Late</button>
<p id="sum"></p><p id="secret" hidden>secret</p><p id="note"></p><script>
const $=i=>document.getElementById(i)
$('go').onclick=()=>setTimeout(()=>{$('sum').textContent=(rate*$('n').valueAsNumber*$('kind').value).toFixed(2)},300)
$('hang').onclick=()=>{for(;;);}
$('late').onclick=()=>{$('note').textContent='done';setTimeout(()=>{throw new Error('too late')})}
</script></body></html>`
const files=[{path:'web/page.html',content:html.replace('<script>','<script src="rate.js"></script><script>')},{path:'web/rate.js',content:'const rate=1.5\n'}]
const check=(about,...steps)=>({page:'web/page.html',about,steps:steps.map(([action,id,text])=>({do:action,id,...(text===undefined?{}:{text})}))})
const go=['click','go'],two=['type','n','2']
const list=[
  check('sum',two,go,['shows','sum','3.00'],['lacks','sum','NaN']),
  check('option',two,['type','kind','Two'],go,['shows','sum','6.00']),
  // Every check below fails.
  check('other sum',two,go,['shows','sum','4']),
  check('switched off',['click','off'],['shows','sum','4']),
  check('no such option',['type','kind','Three'],['shows','kind','Three']),
  check('unwanted',two,go,['shows','sum','3.00'],['lacks','sum','3.00']),
  check('late error',['click','late'],['shows','note','done'],['lacks','note','x'])]
// Only for this computer, because the build would wait for each of them in turn.
const more=[check('not there',['shows','nothing','4']),check('hidden',['shows','secret','secret']),check('stuck',['click','hang'],['shows','sum','4'])]

test('this computer and the build on GitHub judge the same page alike, and the Office says what it met',{skip:!browser&&'No browser'},async()=>{
  const root=mkdtempSync(join(tmpdir(),'checks-'))
  try{
    for(const {path:name,content} of [...files,{path:'ci/acceptance.json',content:JSON.stringify(list)}]){mkdirSync(join(root,name,'..'),{recursive:true});writeFileSync(join(root,name),content)}
    const [log,ran]=await Promise.all([
      new Promise(resolve=>execFile(process.execPath,[path('scripts/delivery-gate/verify.mjs'),root],{encoding:'utf8',timeout:90000,env:{...process.env,CHROME_PATH:browser}},(error,out,err)=>resolve(out+err))),
      // A page that stops answering takes nothing from the checks beside it.
      tryChecks({files,browser,checks:[...list,...more]})])
    const results=list.map(c=>ran[checkId(c)])
    assert.deepEqual(results.map(failed),list.map((_,i)=>i>1))
    assert.deepEqual(diagnose(log).checks,results.flatMap((r,i)=>failed(r)?[i+1]:[]),log)
    const said=[...list.slice(2),...more].map(c=>sentence(c,ran[checkId(c)]).replace(/^web\/page\.html \([^)]*\): /,''))
    assert.match(said.splice(4,1)[0],/#note must not show "x", but the page reports a script error: Error: too late/)
    assert.deepEqual(said,['type "2" into #n, then click #go, then #sum must show "4", but it shows "3.00"',
      'click #off, but the element is disabled or read-only at that moment',
      'type "Three" into #kind, but its options are: One | Two',
      'type "2" into #n, then click #go, then #sum must show "3.00", then #sum must not show "3.00", but it shows "3.00"',
      '#nothing must show "4", but the page has no element with this id at that moment',
      '#secret must show "secret", but the element is hidden at that moment',
      'click #hang, but the page stopped answering'])
  }finally{rmSync(root,{recursive:true,force:true})}
})

test('a page that a build step makes first is left to the build',async()=>{
  const app=script=>[{path:'web/package.json',content:JSON.stringify({scripts:{[script]:'x'}})}]
  assert.deepEqual([needsBuild(app('build')),needsBuild(app('test')),needsBuild(files)],[true,false,false])
  // Neither case opens a browser.
  assert.deepEqual(await tryChecks({files:app('build'),checks:list,browser:'/none'}),{})
  assert.deepEqual(await tryChecks({files,checks:[],browser:'/none'}),{})
})

test('results are told in a few whole lines, and only for the steps that were tried',()=>{
  assert.equal(checkId(list[0]),checkId({...list[0],about:'Other words',task:'T001'}))
  assert.notEqual(checkId(list[0]),checkId(list[1]))
  assert.equal(ranRule({passed:0,failing:[]}),'')
  assert.match(ranRule({passed:2,failing:[]}),/ran 2 acceptance checks of the tester on this version.*All of them passed\.$/)
  assert.match(ranRule({passed:1,failing:['x']},'tester'),/on the delivered page.*1 passed\. Failed \(data\): \["x"\].*When the page is wrong, list the defect/)
  const long=sentence(check('long',...Array(12).fill(['type','n','9'.repeat(150)])),{step:12,sees:'off'})
  assert.ok(long.length<420&&long.startsWith('web/page.html (long): … ')&&long.endsWith('at that moment'),long)
  const many=measuredRule(Array.from({length:12},(_,i)=>'line '+i+' '+'x'.repeat(300)))
  assert.ok(many.startsWith(measured)&&many.length<1700&&many.endsWith('; and 8 more'),many.slice(-40))
  assert.equal(readFileSync(path('scripts/delivery-gate/verify.mjs'),'utf8').includes("from './steps.mjs'"),true)
})
