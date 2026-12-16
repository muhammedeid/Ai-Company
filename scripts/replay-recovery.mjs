import {cpSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {path,json} from './common.mjs'
import {board,validate} from './workflow.mjs'
import {readOutput} from '../apps/api/src/artifacts.mjs'
import {digest,gate} from '../apps/api/src/sql-evidence.mjs'
import {reviewState} from '../apps/api/src/reviews.mjs'
import {conflicts as schemaConflicts} from './sql-repair.mjs'

// Explicit offline replay. All synthetic evidence lives in a disposable copy.
const id='devops-build-monitor', task='T029'
const record='office/memory/private/worker-'+id+'.json'
const evidence='office/memory/private/sql-'+id+'-'+task+'.json'
// Once accepted, audit the live receipts without manufacturing a failed run.
const data=validate(board())
const delivery=data.tasks.find(t=>t.project===id&&t.id===task)
if(delivery?.status==='done'){
  const items=json(record).items
  const files={}
  for(const key of ['T020',task]){
    const row=data.tasks.find(t=>t.project===id&&t.id===key)
    const entry=items.find(e=>e.id===key)
    assert.ok(row?.status==='done'&&row.result.startsWith('Owner accepted '+entry.folder+' '))
    entry.files.forEach((f,i)=>{
      const text=readOutput(id,entry,i)
      if(key===task)files[f.path]=text
      else if(/^db\/001(?:_init)?\.sql$/.test(f.path))files['db/001.sql']=text
    })
  }
  assert.ok(delivery.after.includes('T020'))
  assert.equal(files['db/001.sql'].replaceAll('\r\n','\n').trim(),
    readFileSync(path('projects/'+id+'/db/001.sql'),'utf8').replaceAll('\r\n','\n').trim())
  assert.deepEqual(schemaConflicts(files),[])
  const item=items.find(e=>e.id===task)
  const votes=reviewState(delivery,item,value=>'"'+digest(JSON.stringify(value))+'"')
  assert.ok(votes.required.every(role=>votes.votes.some(v=>v.role===role&&v.verdict==='approve'))&&!votes.changes)
  const result=gate(id,item,data.projects.find(p=>p.id===id).repo)
  assert.equal(result?.status,'passed')
  console.log('Accepted delivery verified against local receipts, baseline and independent reviews.',result.link)
  process.exit(0)
}
const root=mkdtempSync(path('replay-'))
const local=p=>join(root,p)
const load=p=>import(pathToFileURL(local(p)))
let api
try{
  for(const p of ['scripts','apps/api/src','office/agents','office/skills','office/templates','office/routing.json','office/company.json','office/memory/private/board.json',record,evidence,'projects/'+id+'/db/001.sql'])
    cpSync(path(p),local(p),{recursive:true})
  // Support read-only source files by applying the integration patch only to the fixture.
  if(!readFileSync(local('scripts/board.mjs'),'utf8').includes('recover PROJECT TASK')){
    const args=['-c','safe.directory='+path('').replaceAll('\\','/').replace(/\/$/,''),'apply','--directory='+basename(root)]
    for(const flags of [['--check'],[]])execFileSync('git',[...args,...flags,'orchestrator.patch'],{cwd:path(''),windowsHide:true})
  }
  mkdirSync(local('office/board'))
  for(const e of json(record).items.filter(e=>['T020',task].includes(e.id)))
    for(const f of e.files)cpSync(path(e.folder+'/'+f.path),local(e.folder+'/'+f.path))
  const board=(...args)=>execFileSync(process.execPath,['scripts/board.mjs',...args],{cwd:root,encoding:'utf8',windowsHide:true})
  const ci=await load('scripts/project-ci.mjs')
  const {conflicts}=await load('scripts/sql-repair.mjs')
  const {json:read,change}=await load('scripts/common.mjs')
  const old=ci.snapshot(id,task,true)
  assert.equal(conflicts(old.files).length,8)
  // Inject one board rename failure after the worker receipt was committed.
  writeFileSync(local('interrupt.cjs'),`const fs=require('node:fs')
const rename=fs.renameSync
fs.renameSync=(from,to)=>{
  if(require('node:path').basename(to)==='board.json')throw Error('Injected board failure')
  return rename(from,to)
}
require('node:module').syncBuiltinESMExports()`)
  assert.throws(()=>execFileSync(process.execPath,['--require','./interrupt.cjs','scripts/board.mjs','recover',id,task],
    {cwd:root,windowsHide:true,stdio:'pipe'}),/Injected board failure/)
  const saved=read(record).items.find(e=>e.id===task)
  assert.match(board('recover',id,task),/resumed: true/)
  assert.equal(read(record).items.find(e=>e.id===task).folder,saved.folder)
  console.log('Board write failure recovered without a second repair')
  const item=read(record).items.find(e=>e.id===task)
  assert.equal(item.ciRetries,1)
  assert.deepEqual(item.votes,[])
  assert.throws(()=>ci.snapshot(id,task,true),/reviewers/)
  assert.match(board('list',id),/T022 .*needs T029/)
  console.log('Real inputs: eight conflicts, new revision, votes cleared, backend held')
  const fake=local(process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(fake,'simulation')
  process.env.AI_COMPANY_CLAUDE_PATH=fake
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  const token=randomBytes(32).toString('hex')
  const calls=[]
  const executeClaude=async(_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    calls.push(input)
    return {type:'result',subtype:'success',is_error:false,result:'APPROVE\nSimulation only. No live decision.'}
  }
  api=(await load('apps/api/src/server.mjs')).buildApi({token,executeClaude})
  const request=(route='',payload)=>api.inject({method:payload?'POST':'GET',url:'/v1/worker/'+id+route,headers:{host:'127.0.0.1:4317',authorization:'Bearer '+token},payload})
  const offer=(await request('/preview',{model:'review',focus:task,rework:false,claudeLimit:2})).json()
  assert.deepEqual(offer.queue.map(q=>q.owner),['software-architect','backend-developer'])
  assert.equal((await request('/start',{ticket:offer.ticket,consent:true})).statusCode,202)
  for(let i=0;i<100&&(await request()).json().occupied;i++)await new Promise(r=>setTimeout(r,50))
  assert.equal(calls.length,2)
  for(const prompt of calls)for(const e of read(record).items.filter(e=>[task,'T020'].includes(e.id)))
    for(const f of e.files)assert.ok(prompt.includes(readFileSync(local(e.folder+'/'+f.path),'utf8')))
  const revised=ci.snapshot(id,task,true)
  assert.deepEqual(conflicts(revised.files),[])
  const accept=()=>request('/accept',{task,folder:item.folder,approved:true})
  assert.equal((await accept()).statusCode,409)
  change(evidence,x=>Object.assign(x,{sha:'0'.repeat(40),run:1,result:'success',digest:item.recovery.digest}))
  assert.equal((await accept()).statusCode,200)
  assert.doesNotMatch(board('list',id),/T022 .*needs T029/)
  console.log('Simulation: two complete reviews, zero conflicts, old evidence rejected, synthetic success + acceptance released T022')
}finally{
  await api?.close()
  rmSync(root,{recursive:true,force:true})
}
