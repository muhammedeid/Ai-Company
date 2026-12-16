import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {path} from '../scripts/common.mjs'
import {candidate} from '../scripts/memory.mjs'
import {recall,outputGuard} from '../apps/api/src/memory.mjs'
import {parseFiles} from '../apps/api/src/artifacts.mjs'
import {verdict} from '../apps/api/src/reviews.mjs'
import {recordResult} from '../scripts/delivery-ci.mjs'
import {diagnosticLesson} from '../scripts/ci-diagnostics.mjs'

const role='backend-developer'
const staff=new Map([[role,{active:true}]])
const task={project:'pilot',id:'T001',owner:role,title:'Demo',after:[],status:'todo'}
const data={version:1,projects:[{id:'pilot',brief:'Demo'}],tasks:[task]}
const draft={id:'demo1',priority:10,scope:'task',role,task:task.id,summary:'Private design note',source:'T001',expiresOn:'2099-01-01'}
const row=patch=>candidate('pilot',{...draft,...patch},data,staff,'2026-12-16')

test('reject scope escalation, closed tasks, expired notes and unsafe metadata',()=>{
  for(const patch of [{role:'unknown'},{task:'T002'},{approved:true},{scope:'company'}, {source:'b'.repeat(64)},
    {id:'ghp_'+'z'.repeat(20)},{summary:'cookie=fixture'},{summary:'user: pasted chat'},{expiresOn:'2026-12-16'}])
    assert.throws(()=>row(patch))
  assert.throws(()=>candidate('pilot',draft,{...data,tasks:[{...task,status:'done'}]},staff))
})
test('private content is rejected in decoded provider output and reviewer findings',()=>{
  const mem=recall([row()],task,role,()=>false,'2026-12-16')
  const guard=outputGuard(mem,()=>false)
  assert.throws(()=>parseFiles(JSON.stringify({summary:'Draft',files:[{path:'api.md',content:'PRIVATE  design\nnote'}]}),true,guard))
  assert.throws(()=>verdict('APPROVE\nDetails: Private design note',guard))
  assert.equal(guard('Design confirmed'),false)
})
test('strict memory budget reports omitted whole notes',()=>{
  const notes=Array.from({length:4},(_,i)=>row({id:'m'+i,summary:String(i).repeat(390)}))
  const result=recall(notes,task,role)
  assert.ok(result.summary.length<=1200)
  assert.equal(result.omitted,2)
  assert.ok(!result.summary.includes('2'.repeat(30)))
  assert.equal(recall(notes,task,'qa-engineer'),null)
})
test('a green run preserves only the prior diagnostic code for lesson suggestions',()=>{
  const t={...task,ci:{repo:'test/pilot',status:'failed',run:2,attempt:1,failure:{code:'backend-compile',finding:'Do not copy'}}}
  const out=recordResult(data,t,{repo:t.ci.repo,status:'passed',run:3,attempt:1,failure:null})
  assert.equal(diagnosticLesson(out.resolvedCode).owner,role)
  assert.ok(!JSON.stringify(out).includes('Do not copy'))
})
test('preview binds approval to a single exact record and withdrawal stops recall',t=>{
  const root=mkdtempSync(path('memory-cli-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const p of ['apps/api/src','scripts','packages/memory','office/company.json','office/routing.json','office/agents','office/skills'])
    cpSync(path(p),join(root,p),{recursive:true})
  mkdirSync(join(root,'office/memory/private'),{recursive:true})
  writeFileSync(join(root,'office/memory/private/board.json'),JSON.stringify(data))
  const cli=(cmd,args=[],input=draft,expected=0)=>{
    const r=spawnSync(process.execPath,['scripts/memory.mjs',cmd,'pilot',...args],{cwd:root,encoding:'utf8',input:JSON.stringify(input),windowsHide:true})
    assert.equal(r.status,expected,r.stderr)
    if(!expected)return JSON.parse(r.stdout)
  }
  const {digest}=cli('preview')
  assert.deepEqual(cli('list'),[])
  cli('approve',[digest],{...draft,priority:1},1)
  cli('approve',[digest])
  assert.equal(cli('list')[0].approved,true)
  cli('approve',[digest],draft,1)
  cli('withdraw',[draft.id,digest])
  assert.equal(cli('list')[0].approved,false)
})
