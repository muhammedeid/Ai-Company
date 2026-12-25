import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {spawnSync} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {delimiter,join} from 'node:path'
import {path} from '../scripts/common.mjs'
import {readReady,phoneFiles,isReady,wantedReady,phoneRules} from '../apps/api/src/ready-files.mjs'
import {readCode} from '../apps/api/src/code-check.mjs'
import {clean} from '../apps/api/src/artifacts.mjs'
import {readApp} from '../scripts/delivery-gate/phone.mjs'
import {diagnose} from '../scripts/ci-diagnostics.mjs'
import {hosting} from '../scripts/delivery-publish.mjs'

function load({files=phoneFiles,...extra}={}){
  const window={...extra}
  const context=vm.createContext({window,URL,setTimeout,clearTimeout,atob,fetch:extra.fetch,Error})
  for(const name of files)vm.runInContext(readReady(name),context)
  return window.Phone
}
const home='https://practice.invalid/Main',as=who=>({Authorization:'Basic '+btoa(':'+who)})
const patch={'Content-Type':'application/json-patch+json'}
const add=values=>Object.entries(values).map(([name,value])=>({op:'add',path:'/fields/'+name,value}))
const good={'System.Title':'Scanner reads nothing','Custom.Customer':'Cedar Clinics'}
const create=(phone,values,who='practice-support',query='')=>phone.request({method:'POST',url:home+'/Support%20Desk/_apis/wit/workitems/$Issue?api-version=7.0'+query,headers:{...as(who),...patch},body:add(values),timeout:3000})

test('the practice server gives the form and keeps the permissions of each person',async()=>{
  const phone=load(),get=(at,who='practice-support')=>phone.request({url:home+at,headers:as(who)})
  assert.equal((await get('/_apis/projects?api-version=7.0','wrong')).status,401)
  assert.equal((await get('/_apis/connectionData?api-version=7.0-preview')).data.authenticatedUser.providerDisplayName,'Salma Practice')
  assert.equal((await get('/_apis/connectionData?api-version=7.0')).status,400)
  assert.equal((await get('/_apis/projects?api-version=7.2')).data.typeKey,'VssVersionOutOfRangeException')
  const {data}=await get('/Support%20Desk/_apis/wit/workitemtypes/Issue/fields?$expand=allowedValues&api-version=7.0')
  const customer=data.value.find(f=>f.referenceName==='Custom.Customer')
  assert.ok(customer.alwaysRequired&&customer.allowedValues.includes('Cedar Clinics'))
  const refused=await create(phone,good,'practice-viewer')
  assert.equal(refused.status,403)
  assert.match(refused.data.message,/permissions/)
})

test('an issue is saved by the rules of the server and is found again',async()=>{
  const phone=load(),mine=async title=>(await phone.request({method:'POST',url:home+'/Support%20Desk/_apis/wit/wiql?api-version=7.0',headers:{...as('practice-support'),'Content-Type':'application/json'},
    body:{query:"SELECT [System.Id] FROM WorkItems WHERE [System.CreatedBy] = @me AND [System.Title] = '"+title+"' ORDER BY [System.Id] DESC"}})).data.workItems
  const missing=await create(phone,{'System.Title':'x'})
  assert.equal(missing.data.customProperties.RuleValidationErrors[0].fieldReferenceName,'Custom.Customer')
  // This rule is not in the definition of the type, so only the server knows it.
  const branch=await create(phone,{...good,'Custom.Channel':'Branch visit'})
  assert.equal(branch.data.customProperties.RuleValidationErrors[0].fieldReferenceName,'Custom.BranchName')
  assert.equal((await create(phone,good,'practice-support','&validateOnly=true')).data.id,-1)
  assert.equal((await mine(good['System.Title'])).length,0)
  const saved=await create(phone,good)
  assert.equal(saved.status,200)
  assert.equal(saved.data.fields['System.CreatedBy'].displayName,'Salma Practice')
  assert.equal((await mine(good['System.Title']))[0].id,saved.data.id)
  assert.equal((await create(phone,good,'practice-support','&bypassRules=true')).status,403)
  await assert.rejects(create(phone,{...good,'System.Title':'lost answer 1'}),e=>e.code==='offline'&&e.mayBeDone)
  assert.equal((await mine('lost answer 1')).length,1)
  await assert.rejects(create(phone,{...good,'System.Title':'server down 1'}))
  assert.equal((await mine('server down 1')).length,0)
})

test('the installed app uses the phone itself and never sends anything without encryption',async()=>{
  const calls=[],kept=new Map(),native=name=>async options=>{
    calls.push([name,options])
    if(name==='request')return {status:200,headers:{'Content-Type':'application/json'},data:'{"ok":1}'}
    if(name==='internalSetItem')kept.set(options.prefixedKey,options.data)
    if(name==='internalGetItem')return {data:kept.get(options.prefixedKey)??null}
    if(name==='internalClearItemsWithPrefix')for(const key of [...kept.keys()])if(key.startsWith(options.prefix))kept.delete(key)
  }
  const plugins={CapacitorHttp:{request:native('request')},CapacitorCookies:{clearAllCookies:native('cookies')},
    SecureStorage:{internalSetItem:native('internalSetItem'),internalGetItem:native('internalGetItem'),internalClearItemsWithPrefix:native('internalClearItemsWithPrefix')}}
  const phone=load({files:[phoneFiles[0]],Capacitor:{isNativePlatform:()=>true,Plugins:plugins}})
  assert.equal(phone.installed,true)
  const answer=await phone.request({method:'post',url:'https://boards.example.com/a',headers:patch,body:[{a:1}]})
  assert.equal(answer.data.ok,1)
  assert.equal(calls[0][1].data,'[{"a":1}]')
  assert.equal(calls[0][1].disableRedirects,true)
  await assert.rejects(phone.request({url:'http://boards.example.com:3080/a',headers:as('x')}),e=>e.code==='unsafe')
  await assert.rejects(phone.request({url:'boards'}),e=>e.code==='address')
  assert.equal(calls.length,1)
  await phone.vault.set('entry','value')
  assert.equal(await phone.vault.get('entry'),'value')
  await phone.vault.clear()
  assert.equal(await phone.vault.get('entry'),null)
  assert.ok(calls.some(c=>c[0]==='cookies'))
  plugins.CapacitorHttp.request=async()=>({status:502,headers:{},data:'Bad gateway'})
  assert.deepEqual([(await phone.request({method:'POST',url:'https://boards.example.com/a'})).mayBeDone,(await phone.request({url:'https://boards.example.com/a'})).mayBeDone],[true,false])
  plugins.CapacitorHttp.request=()=>new Promise(()=>{})
  await assert.rejects(phone.request({url:'https://boards.example.com/a',timeout:20}),e=>e.code==='timeout'&&!e.mayBeDone)
  await assert.rejects(phone.request({method:'POST',url:'https://boards.example.com/a',timeout:20}),e=>e.code==='timeout'&&e.mayBeDone)
  assert.throws(()=>phone.practice({origin:'https://boards.example.com'}))
})

test('the ready files join a delivery that links them and pass the checks of the Office',async()=>{
  const page={path:'index.html',content:'<script src="phone/phone.js" defer></script><script src="app.js" defer></script>'}
  assert.deepEqual(wantedReady([page]),['phone/phone.js'])
  assert.deepEqual(wantedReady([{path:'README.md',content:'phone/phone.js'}]),[])
  assert.ok(phoneFiles.every(isReady)&&!isReady('phone/other.js'))
  for(const name of phoneFiles)assert.ok(clean(readReady(name),()=>false),name)
  assert.ok(clean(phoneRules.join('\n'),()=>false))
  const kit=phoneFiles.map(path=>({path,content:readReady(path)}))
  assert.deepEqual(await readCode([page,{path:'app.js',content:'Phone.vault.get("a").then(value=>{document.title=value??""})'},...kit]),[])
})

test('a native build that fails is told in the first line, and nothing of it stays behind',()=>{
  const root=mkdtempSync(join(tmpdir(),'phone-kit-')),bin=join(root,'bin')
  try{
    cpSync(path('tests/fixtures/phone-app'),join(root,'app'),{recursive:true})
    mkdirSync(bin)
    // Stands for npm without a connection.
    writeFileSync(join(bin,process.platform==='win32'?'npm.cmd':'npm'),process.platform==='win32'?'@echo Execution failed for task ":app:x"\r\n@exit /b 7\r\n':'#!/bin/sh\necho "Execution failed for task \':app:x\'"\nexit 7\n',{mode:0o755})
    const r=spawnSync(process.execPath,[path('scripts/delivery-gate/phone.mjs'),'android',join(root,'app')],{encoding:'utf8',timeout:60000,env:{...process.env,PATH:bin+delimiter+process.env.PATH,Path:bin+delimiter+process.env.PATH}})
    assert.equal(r.status,1)
    assert.match(r.stdout,/OFFICE_CHECK phone-build npm ended with 7/)
    assert.equal(diagnose(r.stdout).code,'phone-build')
    // The pages may have their own js/api. A page that needs a file from the top folder api is told so.
    const fill=(name,text)=>{mkdirSync(join(root,'app',name,'..'),{recursive:true});writeFileSync(join(root,'app',name),text)}
    fill('js/api/boards.js','1');fill('api/calls.js','1');fill('more/info.html','<script src="../js/api/boards.js"></script>')
    const build=()=>spawnSync(process.execPath,[path('scripts/delivery-gate/phone.mjs'),'android',join(root,'app')],{encoding:'utf8',timeout:60000,env:{...process.env,PATH:bin+delimiter+process.env.PATH,Path:bin+delimiter+process.env.PATH}}).stdout
    assert.match(build(),/OFFICE_CHECK phone-build npm/)
    fill('more/info.html','<script defer src="../api/calls.js"></script>')
    assert.match(build(),/OFFICE_CHECK phone-app phone-app\.json needs api\/calls\.js in a folder/)
    writeFileSync(join(root,'app','package.json'),'{"scripts":{"start":"node server.js"}}')
    const beside=spawnSync(process.execPath,[path('scripts/delivery-gate/phone.mjs'),'android',join(root,'app')],{encoding:'utf8',timeout:60000})
    assert.match(beside.stdout,/OFFICE_CHECK phone-app phone-app\.json stands beside a server program/)
  }finally{rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
})

test('the settings of a phone app are read strictly',()=>{
  const has=name=>['index.html','icon.svg'].includes(name),read=more=>readApp(JSON.stringify({name:'تذاكر الدعم',id:'com.example.tickets',icon:'icon.svg',...more}),has)
  assert.deepEqual(read({}),{name:'تذاكر الدعم',id:'com.example.tickets',page:'index.html',icon:'icon.svg',color:'#ffffff'})
  for(const more of [{name:''},{name:'a"b'},{name:"a'b"},{name:'x'.repeat(31)},{id:'tickets'},{id:'com.Example.app'},{page:'../x.html'},{page:'other.html'},{icon:'icon.png'},{id:'com.example.new'},{name:'@string/x'},{color:'green'}])assert.ok(read(more).wrong,JSON.stringify(more))
  assert.ok(readApp('{',has).wrong)
  const app=page=>readApp(JSON.stringify({name:'A',id:'com.example.a',page}),()=>true,folder=>folder==='tools')
  assert.deepEqual(['app/start.html','docs/start.html','tools/start.html'].map(page=>!!app(page).wrong),[false,true,true])
  assert.equal(diagnose('OFFICE_CHECK phone-app phone-app.json needs an id').owner,'mobile-developer')
  assert.match(diagnose('OFFICE_CHECK phone-app x').finding,/must not load files from the top folders api/)
  // The native project belongs to the Office, so its maker never gets this one back.
  assert.equal(diagnose("OFFICE_CHECK phone-build sh ended with 1\n> Task :app:x FAILED\nExecution failed for task ':app:x'").owner,'devops-engineer')
  assert.deepEqual(hosting(['index.html','phone-app.json'],'app'),{})
})
