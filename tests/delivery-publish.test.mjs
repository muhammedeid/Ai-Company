import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {path} from '../scripts/common.mjs'
import {account,hosting,repoName,upload} from '../scripts/delivery-publish.mjs'
import {baseline,blob,inspect} from '../scripts/delivery-ci.mjs'
import {diagnose} from '../scripts/ci-diagnostics.mjs'
import {guide} from '../scripts/project-guide.mjs'

const sha=text=>createHash('sha1').update(text).digest('hex')
// A small GitHub: one repository with content-addressed trees.
function github({exists=true,files={'README.md':'# x'},...extra}={}){
  const calls=[],trees=new Map(),commits=new Map(),blobs=new Map()
  const tree=entries=>{for(const text of Object.values(entries))blobs.set(blob(text),text);const id=sha(JSON.stringify(Object.entries(entries).sort()));trees.set(id,entries);return id}
  const commit=(t,parents)=>{const id=sha(t+parents);commits.set(id,{tree:{sha:t}});return id}
  let repo=exists?{private:true,full_name:'me/lunch',default_branch:'main',archived:false,...extra}:null
  let head=commit(tree(files),'')
  const api=(method,url,data)=>{
    calls.push(method+' '+url)
    const rest=url.replace('repos/me/lunch','')
    if(url==='user')return {login:'me'}
    if(url==='user/repos'){repo={private:data.private,full_name:'me/'+data.name,default_branch:'main',archived:false};return repo}
    if(rest==='')return repo
    if(rest==='/git/ref/heads/main')return {object:{sha:head}}
    if(rest.startsWith('/git/commits/'))return commits.get(rest.slice(13))
    if(rest.startsWith('/git/trees/'))return {truncated:false,tree:Object.entries(trees.get(commits.get(rest.slice(11,51))?.tree.sha??rest.slice(11,51))).map(([path,text])=>({path,type:'blob',mode:'100644',sha:blob(text)}))}
    if(rest.startsWith('/git/blobs/'))return {content:Buffer.from(blobs.get(rest.slice(11))).toString('base64')}
    if(rest==='/git/trees')return {sha:tree({...trees.get(data.base_tree),...Object.fromEntries(data.tree.map(e=>[e.path,e.content]))})}
    if(rest==='/git/commits')return {sha:commit(data.tree,data.parents)}
    if(method==='PATCH'&&rest==='/git/refs/heads/main'){assert.equal(data.force,false);head=data.sha;return {}}
    throw Error('Unexpected '+method+' '+url)
  }
  return {api,calls,files:()=>trees.get(commits.get(head).tree.sha),head:()=>head,
    drop(name){const {[name]:gone,...rest}=trees.get(commits.get(head).tree.sha);head=commit(tree(rest),head)},
    edit(name,text){head=commit(tree({...trees.get(commits.get(head).tree.sha),[name]:text}),head)}}
}
const input=(task='T001',files={'web/index.html':'<p>1</p>'},extra={})=>({slug:'me/lunch',account:'me',linked:false,
  manifest:{project:'lunch',task,digest:task.padEnd(64,'0')},files:{'ci/verify.mjs':'check',...files},...extra})

test('an upload creates a private repository and later deliveries build on it',()=>{
  const hub=github({exists:false})
  const first=upload(input(),hub.api)
  assert.equal(first.sha,hub.head())
  assert.ok(hub.calls.includes('POST user/repos'))
  assert.deepEqual(upload({...input(),trusted:[first.sha]},hub.api),first)
  const second=upload({...input('T002',{'web/app.js':'1'}),trusted:[first.sha]},hub.api)
  assert.equal(second.mixed,undefined)
  // Without a record of the last commit the Office cannot call the repository its own.
  assert.equal(upload(input('T001',{'web/index.html':'<p>2</p>'}),hub.api).mixed,true)
  assert.equal(hub.files()['web/index.html'],'<p>2</p>')
  assert.equal(hub.files()['web/app.js'],'1')
  const manifest=JSON.parse(hub.files()['ci/delivery.json'])
  assert.deepEqual([manifest.project,manifest.task,Object.keys(manifest.blobs).sort()],['lunch','T001',['AGENTS.md','CLAUDE.md','ci/verify.mjs','web/app.js','web/index.html']])
  assert.equal(hub.calls.some(c=>/DELETE|merge|pulls/.test(c)),false)
})

test('the uploaded commit satisfies the build evidence check',()=>{
  const hub=github(),delivery=input(),{sha:commit}=upload(delivery,hub.api)
  const base='repos/me/lunch',run={id:5,run_attempt:1,repository:{full_name:'me/lunch'},head_repository:{full_name:'me/lunch'},head_branch:'main',head_sha:commit,event:'push',path:'.github/workflows/delivery-check.yml',status:'completed',conclusion:'success'}
  const get=url=>url.includes('/workflows/')?{total_count:1,workflow_runs:[run]}:url===base+'/actions/runs/5'?run:
    url.includes('/attempts/')?{total_count:1,jobs:[{id:9,run_id:5,head_sha:commit,name:'verify-delivery',conclusion:'success',steps:[{name:'Verify delivery',conclusion:'success'}]}]}:hub.api('GET',url)
  const files=[['web/index.html',blob('<p>1</p>')]]
  assert.equal(inspect({manifest:delivery.manifest,slug:'me/lunch',files},5,get,()=>'').status,'passed')
  assert.throws(()=>inspect({manifest:delivery.manifest,slug:'me/lunch',files:[['web/index.html',blob('other')]]},5,get,()=>''),/mismatch/)
  // The checks are part of the evidence too: an emptied list on GitHub is not a pass.
  assert.throws(()=>inspect({manifest:delivery.manifest,slug:'me/lunch',files:[...files,['ci/acceptance.json',blob('[1]')]]},5,get,()=>''),/mismatch/)
})

test('a build that ran with another check than the uploaded one proves nothing',()=>{
  const gated={'.github/workflows/delivery-check.yml':'jobs','ci/verify.mjs':'check','ci/steps.mjs':'steps','ci/acceptance.json':'[]','web/index.html':'<p>1</p>'}
  const base='repos/me/lunch',delivery=input('T001',gated),files=[['web/index.html',blob('<p>1</p>')],...baseline(delivery.files)]
  assert.deepEqual(baseline(delivery.files).map(([name])=>name),['.github/workflows/delivery-check.yml','ci/acceptance.json','ci/steps.mjs','ci/verify.mjs'])
  const judge=hub=>{
    const commit=hub.head(),run={id:5,run_attempt:1,repository:{full_name:'me/lunch'},head_repository:{full_name:'me/lunch'},head_branch:'main',head_sha:commit,event:'push',path:'.github/workflows/delivery-check.yml',status:'completed',conclusion:'success'}
    return inspect({manifest:delivery.manifest,slug:'me/lunch',files,gated:true},5,url=>url.includes('/workflows/')?{total_count:1,workflow_runs:[run]}:url===base+'/actions/runs/5'?run:
      url.includes('/attempts/')?{total_count:1,jobs:[{id:9,run_id:5,head_sha:commit,name:'verify-delivery',conclusion:'success',steps:[{name:'Verify delivery',conclusion:'success'}]}]}:hub.api('GET',url),()=>'').status
  }
  // An empty list of checks is bound as exactly as a full one.
  for(const text of ['[{}]',null]){
    const hub=github()
    upload(delivery,hub.api)
    if(text===null)hub.drop('ci/acceptance.json');else hub.edit('ci/acceptance.json',text)
    assert.throws(()=>judge(hub),/mismatch/)
  }
  for(const name of ['.github/workflows/delivery-check.yml','ci/verify.mjs','ci/steps.mjs']){
    const hub=github()
    upload(delivery,hub.api)
    assert.equal(judge(hub),'passed')
    hub.edit(name,'exit 0')
    assert.throws(()=>judge(hub),/mismatch/,name)
  }
  for(const name of ['ci/node_modules/typescript/index.js','ci/helper.mjs','node_modules','node_modules/x/index.js','web/node_modules/x/index.js']){
    const hub=github()
    upload(delivery,hub.api)
    hub.edit(name,'exit 0')
    assert.throws(()=>judge(hub),/Unknown file/,name)
  }
  // Any other change leaves the result readable, but it belongs to another commit. The next upload knows that too.
  for(const name of ['notes.md','.npmrc','web/other.js']){
    const hub=github(),{sha:mine}=upload(delivery,hub.api)
    hub.edit(name,'Mine')
    assert.equal(judge(hub),'passed')
    assert.notEqual(hub.head(),mine)
    for(const again of [delivery,input('T001',{...gated,'web/index.html':'<p>2</p>'})])assert.equal(upload({...again,trusted:[mine]},hub.api).mixed,true,name)
    // The owner accepted the result of the changed repository, so work continues from there.
    assert.equal(upload({...delivery,trusted:[hub.head()]},hub.api).mixed,undefined)
  }
})

test('an upload whose last answer is lost asks the branch before anything is sent again',()=>{
  const hub=github(),lose=after=>(method,url,data)=>{
    if(method==='PATCH'){if(after)hub.api(method,url,data);throw Error('No answer')}
    return hub.api(method,url,data)
  }
  const before=hub.head()
  assert.throws(()=>upload(input(),lose(false)),error=>error.message==='No answer'&&/^[a-f0-9]{40}$/.test(error.made))
  assert.equal(hub.head(),before)
  const {sha:done}=upload(input(),lose(true))
  assert.equal(done,hub.head())
  assert.notEqual(done,before)
})

test('uploads refuse public, foreign, missing or edited repositories without writing',()=>{
  const cases=[[{private:false},{},'repo-public'],[{archived:true},{},'repo-closed'],[{files:{'src/app.js':'mine'}},{},'repo-used'],
    [{files:{'ci/delivery.json':'{"project":"other"}'}},{},'repo-used'],[{files:{'ci/delivery.json':'broken'}},{},'repo-used'],[{files:{'ci/delivery.json':'{"project":"lunch","task":"T029"}'}},{},'repo-used'],
    [{exists:false},{linked:true},'repo-missing'],[{},{account:'someone'},'account']]
  for(const [state,extra,code] of cases){
    const hub=github(state)
    assert.throws(()=>upload(input('T001',undefined,extra),hub.api),{message:code})
    assert.equal(hub.calls.some(c=>!c.startsWith('GET')),false,code)
  }
  const hub=github()
  upload(input(),hub.api)
  hub.edit('web/index.html','<p>edited on GitHub</p>')
  assert.throws(()=>upload(input('T001',{'web/index.html':'<p>2</p>'}),hub.api),{message:'remote-changed'})
  assert.equal(hub.files()['web/index.html'],'<p>edited on GitHub</p>')
  for(const name of ['','.','../x','a/b','x.git','-a'])assert.equal(repoName(name),false)
})

test('the account check reports sign-in and permission without returning the token',()=>{
  const reply=(scopes,status=0)=>()=>({status,stdout:'HTTP/2.0 200 OK\r\n'+(scopes===undefined?'':'X-Oauth-Scopes: '+scopes+'\r\n')+'\r\n{"login":"me"}'})
  assert.deepEqual(account(reply('gist, repo, workflow')),{status:'ready',account:'me'})
  assert.deepEqual(account(reply('gist, repo')),{status:'scope',account:'me'})
  assert.deepEqual(account(reply()),{status:'ready',account:'me'})
  assert.deepEqual(account(reply('',1)),{status:'signed-out'})
  assert.deepEqual(account(()=>({error:Error('ENOENT')})),{status:'missing'})
})

const chrome=[process.env.CHROME_PATH,'google-chrome','chromium'].find(c=>c&&spawnSync(c,['--version']).status===0)
test('the build check opens pages and names what is wrong',{skip:!chrome&&'No browser under the names that the Ubuntu build uses'},()=>{
  const root=mkdtempSync(join(tmpdir(),'gate-'))
  const verify=files=>{
    const dir=mkdtempSync(join(root,'case-'))
    mkdirSync(join(dir,'web'))
    for(const [name,text] of Object.entries(files))writeFileSync(join(dir,name),text)
    const r=spawnSync(process.execPath,[path('scripts/delivery-gate/verify.mjs'),dir],{encoding:'utf8',timeout:60000})
    return [r.status,r.status?diagnose(r.stdout+r.stderr).code:'']
  }
  const html='<!doctype html><html dir="rtl"><link rel="stylesheet" href="app.css"><body><h1>Lunch</h1>'
  try{
    assert.deepEqual(verify({'web/index.html':html,'web/app.css':'h1{color:teal}'}),[0,''])
    assert.deepEqual(verify({'web/index.html':html,'web/app.css':'h1{position:absolute;left:-9999px}'}),[1,'page-overflow'])
    assert.deepEqual(verify({'web/index.html':html}),[1,'page-missing'])
    assert.deepEqual(verify({'web/a.js':'const a={'}),[1,'page-syntax'])
    // A pass must mean that something reached every delivered code file.
    const quiet='{"name":"x","version":"1.0.0"}'
    assert.deepEqual(verify({'package.json':quiet,'web/a.js':'const a={'}),[1,'page-syntax'])
    assert.deepEqual(verify({'package.json':quiet,'web/a.js':'let a','web/b.ts':'let b'}),[1,'not-covered'])
    assert.deepEqual(verify({'package.json':quiet,'web/index.html':html}),[1,'page-missing'])
    const build='{"name":"x","version":"1.0.0","scripts":{"build":"node -e 0"}}'
    assert.deepEqual(verify({'package.json':build,'web/server.js':'const a={'}),[1,'page-syntax'])
    assert.deepEqual(verify({'package.json':build,'web/server.js':'function f(res){res.end("<h1>Lunch</h1>")'}),[1,'page-syntax'])
    assert.equal(verify({'package.json':build,'web/view.js':'export default ()=><p>Hi</p>'})[0],0)
    assert.deepEqual(verify({'web/a.js':'let a','web/b.sql':'select 1'}),[1,'not-covered'])
    assert.equal(verify({'web/a.js':'import x from "./b.js"\nexport default x'})[0],0)
  }finally{rmSync(root,{recursive:true,force:true})}
})

test('acceptance checks use the page like a person and compare whole numbers',{skip:!chrome&&'No browser under the names that the Ubuntu build uses'},()=>{
  const root=mkdtempSync(join(tmpdir(),'gate-'))
  const page=`<!doctype html><html dir="rtl"><body><h1>SLO</h1><input id="slo" type="number" step="any">
    <select id="days"><option value="30">٣٠ يوم</option><option value="7">٧ أيام</option></select><button id="go">Go</button><p id="out"></p><p id="err" hidden></p><script>
    const $=i=>document.getElementById(i)
    $('go').onclick=()=>setTimeout(()=>{const v=$('slo').value,bad=v===''||v<0||v>100
      if(v==='150')alert('Too high')
      $('err').hidden=!bad;$('err').textContent='From 0 to 100';$('out').textContent=bad?'':((100-v)/100*$('days').value*1440).toFixed(1).replace(/\\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]).replace('.','٫')+' دقيقة'},150)
    </script></body></html>`
  const type=(id,text)=>({do:'type',id,text}),go={do:'click',id:'go'},shows=(id,text)=>({do:'shows',id,text}),lacks=(id,text)=>({do:'lacks',id,text})
  const checks=[[type('slo','99.9'),go,shows('out','43.2'),lacks('err','100')],
    [type('slo','99.9'),type('days','7'),go,shows('out','10.1 دقيقة')],
    [type('slo','150'),go,shows('err','100'),lacks('out','دقيقة')],
    [type('slo',''),go,shows('err','100')],
    // Every check below must fail.
    [type('slo','99.9'),go,shows('out','3.2')],[type('slo','99.9'),go,shows('out','43')],
    [{do:'click',id:'gone'},shows('out','1')],[{do:'other',id:'out'}],[lacks('gone','x')]].map(steps=>({page:'web/slo.html',about:'x',steps}))
  try{
    mkdirSync(join(root,'web'));mkdirSync(join(root,'ci'))
    writeFileSync(join(root,'web/slo.html'),page)
    writeFileSync(join(root,'ci/acceptance.json'),JSON.stringify(checks))
    const started=Date.now()
    const r=spawnSync(process.execPath,[path('scripts/delivery-gate/verify.mjs'),root],{encoding:'utf8',timeout:60000})
    assert.equal(r.status,1)
    assert.deepEqual(diagnose(r.stdout+r.stderr).checks,[5,6,7,8,9],r.stdout+r.stderr)
    // The checks need about 14 seconds. A spare 30 second limit would keep the run alive beyond that.
    assert.ok(Date.now()-started<25000,'A spare time limit kept the check running')
    // A page that is not there is a failed check, and a broken list never counts as a pass.
    writeFileSync(join(root,'ci/acceptance.json'),JSON.stringify([{...checks[0],page:'web/none.html'}]))
    assert.deepEqual(diagnose(spawnSync(process.execPath,[path('scripts/delivery-gate/verify.mjs'),root],{encoding:'utf8',timeout:60000}).stdout).checks,[1])
    writeFileSync(join(root,'ci/acceptance.json'),'{broken')
    assert.equal(spawnSync(process.execPath,[path('scripts/delivery-gate/verify.mjs'),root],{encoding:'utf8',timeout:60000}).status,1)
  }finally{rmSync(root,{recursive:true,force:true})}
})

test('an upload asks again right before each change and keeps the owner\'s own README',()=>{
  let hub=github({exists:false})
  assert.throws(()=>upload(input(),hub.api,()=>false),{message:'stopped'})
  assert.equal(hub.calls.some(c=>!c.startsWith('GET')),false)
  hub=github()
  assert.throws(()=>upload(input(),hub.api,()=>false),{message:'stopped'})
  // Sending a tree sends the files, so nothing at all may be written.
  assert.equal(hub.calls.some(c=>!c.startsWith('GET')),false)
  // A stop between two steps leaves the branch alone, and is not reported as if nothing was sent.
  for(const [yes,sent] of [[1,['POST repos/me/lunch/git/trees']],[2,['POST repos/me/lunch/git/trees','POST repos/me/lunch/git/commits']]]){
    let left=yes
    const part=github(),head=part.head()
    assert.throws(()=>upload(input(),part.api,()=>left-->0),{message:'sent'})
    assert.deepEqual([part.calls.filter(c=>!c.startsWith('GET')),part.head()],[sent,head])
  }
  hub=github({files:{'README.md':'My notes'}})
  assert.throws(()=>upload(input('T001',{'README.md':'# Lunch'}),hub.api),{message:'remote-changed'})
  hub=github({exists:false})
  upload(input('T001',{'README.md':'# Lunch'}),hub.api)
  assert.equal(hub.files()['README.md'],'# Lunch')
  hub=github({full_name:'me/Lunch'})
  assert.equal(upload(input(),hub.api).slug,'me/Lunch')
})

test('every repository carries a guide whose commands really work, and a guide of somebody else stays',()=>{
  const hub=github({exists:false}),pack='{"name":"x","version":"1.0.0","scripts":{"build":"node -e 0","test":"node --test","start":"node api/app.mjs"}}'
  upload(input('T001',{'api/package.json':pack,'api/app.test.mjs':"import test from 'node:test'\ntest('works',()=>{})",'README.md':'# Lunch'}),hub.api)
  // The second delivery knows the package only from GitHub.
  upload(input('T002',{'web/index.html':'<h1>1</h1>','ci/acceptance.json':'[{"page":"web/index.html"}]'}),hub.api)
  const text=hub.files()['AGENTS.md'],commands=[...text.matchAll(/^- In `(\w+)`: `([^`]+)`$/gm)].map(m=>[m[1],m[2]])
  assert.deepEqual(commands,[['api','npm install --ignore-scripts'],['api','npm run build'],['api','npm test']])
  assert.match(text,/Pages: `web\/index\.html`\.\n- Node\.js 22 in `api`[^]*Also useful: `npm start` in `api` \(the build does not try it\)\.[^]*Keep the ids/)
  assert.equal(hub.files()['CLAUDE.md'],'@AGENTS.md\n')
  assert.deepEqual(JSON.parse(hub.files()['ci/delivery.json']).files,['web/index.html'])
  const root=mkdtempSync(join(tmpdir(),'guide-'))
  try{
    mkdirSync(join(root,'api'))
    for(const name of ['package.json','app.test.mjs'])writeFileSync(join(root,'api',name),hub.files()['api/'+name])
    for(const [dir,command] of commands)assert.equal(spawnSync(command,{cwd:join(root,dir),shell:true,timeout:60000}).status,0,command)
  }finally{rmSync(root,{recursive:true,force:true})}
  // A file that the owner removed on GitHub is not named any more.
  hub.drop('api/package.json')
  upload(input('T002',{'web/index.html':'<h1>1</h1>'}),hub.api)
  assert.doesNotMatch(hub.files()['AGENTS.md'],/npm/)
  hub.edit('AGENTS.md','My rules')
  upload(input('T002',{'web/index.html':'<h1>2</h1>'}),hub.api)
  assert.deepEqual([hub.files()['AGENTS.md'],hub.files()['web/index.html']],['My rules','<h1>2</h1>'])
  // One that a maker delivered is no guide of the Office either.
  const own=github({exists:false})
  upload(input('T001',{'AGENTS.md':'# Rules of the maker'}),own.api)
  upload(input('T002',{'web/index.html':'1'}),own.api)
  assert.equal(own.files()['AGENTS.md'],'# Rules of the maker')
  // A plain page needs no command but the build itself.
  assert.match(guide('x',['index.html'],()=>'',false),/no build step, so open them in a browser\.\n\n## Commands\n\n[^\n]+\n\n- In the top folder: `node ci\/verify\.mjs`/)
  assert.match(guide('x',['a/Api.csproj','b/Tests.csproj','jobs/run.py'],name=>name[0]==='b'?'<PackageReference Include="Microsoft.NET.Test.Sdk"/>':'',false),/`dotnet build Api\.csproj`\n- In `b`: `dotnet build Tests\.csproj`\n- In `b`: `dotnet test Tests\.csproj`/)
})

test('a plain site gets hosting settings that show only the site, and the owner keeps their own',()=>{
  const names=['README.md','docs/qa.txt','docs/data.json','tests/app.test.mjs','js/app.spec.js','notes.txt','robots.txt','index.html','css/a.css','js/lib/x.js','favicon.svg']
  const made=hosting(names,'My.Portfolio_1'),worker=JSON.parse(made['wrangler.jsonc'])
  assert.deepEqual([worker.name,worker.assets,worker.previews,'main' in worker],['my-portfolio-1',{directory:'./'},{},false])
  assert.equal(made['.assetsignore'],'# Visitors can load only the files named here.\n/*\n!/css/\n/css/*\n!/js/\n/js/*\n!/js/lib/\n/js/lib/*\n!/css/a.css\n!/favicon.svg\n!/index.html\n!/js/lib/x.js\n!/robots.txt\n')
  // A project with a build, a server or its own settings is left alone.
  for(const other of [['web/index.html'],['index.html','package.json'],['index.html','api/app.py'],['index.html','wrangler.json'],['README.md']])assert.deepEqual(hosting(other,'x'),{})
  for(const name of ['wrangler.toml','wrangler.json']){
    const own=github({exists:false})
    upload(input(),own.api)
    own.edit(name,'mine')
    upload(input('T002',{'index.html':'1'}),own.api)
    assert.equal(own.files()['wrangler.jsonc'],undefined)
  }
  const hub=github({exists:false}),site=text=>input('T001',{'index.html':text})
  upload(site('1'),hub.api)
  // A part that comes with a later task joins the site.
  upload(input('T002',{'js/app.js':'1'}),hub.api)
  assert.match(hub.files()['.assetsignore'],/!\/index\.html\n!\/js\/app\.js\n/)
  assert.deepEqual(JSON.parse(hub.files()['ci/delivery.json']).files,['js/app.js'])
  // When the project stops being a plain site, a new server file is not opened by the earlier list.
  const grown=github({exists:false})
  upload(input('T001',{'index.html':'1','js/app.js':'1'}),grown.api)
  upload(input('T002',{'package.json':'{}','js/server.js':'secret logic'}),grown.api)
  assert.match(grown.files()['.assetsignore'],/\/js\/\*\n/)
  assert.ok(!grown.files()['.assetsignore'].includes('server'))
  // A site that an earlier Office uploaded has no block for previews yet. The next upload adds it.
  const older=JSON.stringify({...JSON.parse(hub.files()['wrangler.jsonc']),previews:undefined},null,2)+'\n',manifest=JSON.parse(hub.files()['ci/delivery.json'])
  hub.edit('wrangler.jsonc',older)
  hub.edit('ci/delivery.json',JSON.stringify({...manifest,blobs:{...manifest.blobs,'wrangler.jsonc':blob(older)}}))
  assert.equal('previews' in JSON.parse(hub.files()['wrangler.jsonc']),false)
  upload(site('1'),hub.api)
  assert.deepEqual(JSON.parse(hub.files()['wrangler.jsonc']).previews,{})
  hub.edit('wrangler.jsonc','{"name":"mine"}')
  upload(site('2'),hub.api)
  assert.deepEqual([hub.files()['wrangler.jsonc'],hub.files()['index.html']],['{"name":"mine"}','2'])
})
