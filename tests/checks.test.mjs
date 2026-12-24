import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {path} from '../scripts/common.mjs'
import {diagnose} from '../scripts/ci-diagnostics.mjs'
import {checkId,failed,needsBuild,runChecks,sentence,tryChecks} from '../apps/api/src/checks.mjs'
import {act} from '../scripts/delivery-gate/steps.mjs'
import {findBrowser} from '../apps/api/src/browser.mjs'
import {measured,measuredRule,ranRule} from '../apps/api/src/workshop-rules.mjs'

const browser=findBrowser()
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Prices</title><link rel="icon" href="data:,"></head><body>
<input id="n" type="number"><select id="kind"><option value="1">One</option><option value="2">Two</option></select>
<button id="go">Go</button><button id="off" disabled>Off</button><button id="hang">Hang</button><button id="late">Late</button>
<button id="open">Open</button><button id="soon" hidden>Soon</button><button id="leave">Leave</button>
<p id="sum"></p><p id="secret" hidden>secret</p><p id="note"></p><p id="marks">\u20665\u2069</p><script>
const $=i=>document.getElementById(i)
$('go').onclick=()=>setTimeout(()=>{$('sum').textContent=(rate*$('n').valueAsNumber*$('kind').value).toFixed(2)},300)
$('hang').onclick=()=>{for(;;);}
$('open').onclick=()=>setTimeout(()=>{$('soon').hidden=false},700)
$('soon').onclick=()=>{$('note').textContent='open'}
$('leave').onclick=()=>{location.href='next.html'}
$('late').onclick=()=>{$('note').textContent='done';setTimeout(()=>{throw new Error('too late')})}
</script></body></html>`
const files=[{path:'web/page.html',content:html.replace('<script>','<script src="rate.js"></script><script>')},{path:'web/rate.js',content:'const rate=1.5\n'},
  {path:'web/next.html',content:'<!doctype html><html lang="en"><title>Next</title><link rel="icon" href="data:,"><button id="back" onclick="done.textContent=1+1">Back</button><p id="done"></p></html>'}]
const check=(about,...steps)=>({page:'web/page.html',about,steps:steps.map(([action,id,text])=>({do:action,id,...(text===undefined?{}:{text})}))})
const go=['click','go'],two=['type','n','2']
const list=[
  check('sum',two,go,['shows','sum','3.00'],['lacks','sum','NaN']),
  check('option',two,['type','kind','Two'],go,['shows','sum','6.00']),
  // A press may open something a moment later, or another page.
  check('opens',['click','open'],['click','soon'],['shows','note','open']),
  check('leaves',['click','leave'],['click','back'],['shows','done','2']),
  // Every check below fails.
  check('other sum',two,go,['shows','sum','4']),
  check('switched off',['click','off'],['shows','sum','4']),
  check('no such option',['type','kind','Three'],['shows','kind','Three']),
  check('unwanted',two,go,['shows','sum','3.00'],['lacks','sum','3.00']),
  check('late error',['click','late'],['shows','note','done'],['lacks','note','x'])]
// Only for this computer, because the build would wait for each of them in turn.
const more=[check('not there',['shows','nothing','4']),check('hidden',['shows','secret','secret']),check('stuck',['click','hang'],['shows','sum','4']),check('marks',['shows','marks','4'])]

test('this computer and the build on GitHub judge the same page alike, and the Office says what it met',{skip:!browser&&'No browser'},async()=>{
  const root=mkdtempSync(join(tmpdir(),'checks-'))
  try{
    for(const {path:name,content} of [...files,{path:'ci/acceptance.json',content:JSON.stringify(list)}]){mkdirSync(join(root,name,'..'),{recursive:true});writeFileSync(join(root,name),content)}
    const [log,ran]=await Promise.all([
      new Promise(resolve=>execFile(process.execPath,[path('scripts/delivery-gate/verify.mjs'),root],{encoding:'utf8',timeout:90000,env:{...process.env,CHROME_PATH:browser}},(error,out,err)=>resolve(out+err))),
      // A page that stops answering takes nothing from the checks beside it.
      tryChecks({files,browser,checks:[...list,...more]})])
    const results=list.map(c=>ran[checkId(c)])
    assert.deepEqual(results.map(failed),list.map((_,i)=>i>3))
    assert.deepEqual(diagnose(log).checks,results.flatMap((r,i)=>failed(r)?[i+1]:[]),log)
    const said=[...list.slice(4),...more].map(c=>sentence(c,ran[checkId(c)]).replace(/^web\/page\.html \([^)]*\): /,''))
    assert.match(said.splice(4,1)[0],/#note must not show "x", but the page reports a script error: Error: too late/)
    assert.deepEqual(said,['type "2" into #n, then click #go, then #sum must show "4", but it shows "3.00"',
      'click #off, but the element is disabled or read-only at that moment',
      'type "Three" into #kind, but its options are: One | Two',
      'type "2" into #n, then click #go, then #sum must show "3.00", then #sum must not show "3.00", but it shows "3.00"',
      '#nothing must show "4", but the page has no element with this id at that moment',
      '#secret must show "secret", but the element is hidden at that moment',
      'click #hang, but the page stopped answering',
      // Marks of direction do not show, and no prompt accepts them.
      '#marks must show "4", but it shows "5"'])
  }finally{rmSync(root,{recursive:true,force:true})}
})

test('a check that breaks off has no result, and takes none from the others',async()=>{
  const all=[check('one',['click','go'],['shows','sum','3']),{...check('two',go,['shows','sum','4']),page:'web/lost.html'},check('three',['shows','sum','3'])]
  let asked=0
  const site={tab:async()=>({open:async page=>{if(page==='web/lost.html')throw Error('camera')},close:async()=>{},
    // The first question falls into the moment when the page changes. The browser answers that it cannot do it.
    ask:async()=>{if(!asked++)throw Object.assign(Error('camera'),{answered:true});return {result:{value:true}}}})}
  const ran=await runChecks(site,all)
  assert.deepEqual(all.map(c=>ran[checkId(c)]),[{},undefined,{}])
  // A window that broke down answers nothing any more. That is no missing element.
  const silent={tab:async()=>({open:async()=>{},close:async()=>{},ask:async()=>{throw Object.assign(Error('camera'),{answered:true})}})}
  assert.deepEqual(await runChecks(silent,[check('silent',go,['shows','sum','4'])]),{})
  // Without a browser nothing is known, and least of all that a page fails.
  assert.deepEqual(await runChecks({tab:async()=>{throw Error('camera')}},all),{})
})

test('a place is awaited, but pressed only once, even when the answer gets lost on the way to another page',async()=>{
  const run=async(...answers)=>{
    const asked=[]
    const value=async text=>{const [kind]=JSON.parse('['+/\(("[a-z]+","go","")\)$/.exec(text)[1]+']');asked.push(kind);return answers.shift()}
    return [await act({do:'click',id:'go'},value,async()=>{}),asked.join(' ')]
  }
  assert.deepEqual(await run('',undefined,'done',undefined),[true,'ready ready ready click'])
  // The place went away between the two questions, so nothing was pressed.
  assert.deepEqual(await run('done',''),[false,'ready click'])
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
  assert.match(ranRule({passed:2,failing:[],unknown:1}),/All of them passed\. 1 acceptance check more gave no result, so judge that from the files\.$/)
  assert.match(ranRule({passed:1,failing:['x']},'tester'),/on the delivered page.*1 passed\. Failed \(data\): \["x"\].*When the page is wrong, list the defect/)
  const long=sentence(check('long',...Array(12).fill(['type','n','9'.repeat(150)])),{step:12,sees:'off'})
  assert.ok(long.length<420&&long.startsWith('web/page.html (long): … ')&&long.endsWith('at that moment'),long)
  const many=measuredRule(Array.from({length:12},(_,i)=>'line '+i+' '+'x'.repeat(300)))
  assert.ok(many.startsWith(measured)&&many.length<1700&&many.endsWith('; and 8 more'),many.slice(-40))
  assert.equal(readFileSync(path('scripts/delivery-gate/verify.mjs'),'utf8').includes("from './steps.mjs'"),true)
})
