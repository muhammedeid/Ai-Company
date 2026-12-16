import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {path} from '../scripts/common.mjs'

test('board validation reloads routes and rejects incomplete parents',async t=>{
  const root=mkdtempSync(path('route-check-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const file of ['scripts','office/agents','office/skills','office/company.json','office/routing.json'])
    cpSync(path(file),root+'/'+file,{recursive:true})
  const {validate}=await import(pathToFileURL(root+'/scripts/workflow.mjs'))
  const file=root+'/office/routing.json'
  const routes=JSON.parse(readFileSync(file,'utf8'))
  const parent={project:'demo',id:'T1',owner:'backend-developer',title:'Build',status:'done',result:'Tested',after:[],
    route:'instinct',modelId:'instinct',acceptance:'Pass tests',rationale:'Test validation'}
  const child={...parent,id:'T2',after:['T1'],route:'demo-route'}
  const data={version:1,projects:[{id:'demo',brief:'Synthetic project'}],tasks:[parent,child]}
  assert.throws(()=>validate(data),/Unknown planned route/)
  writeFileSync(file,JSON.stringify({...routes,'demo-route':routes.instinct}))
  assert.equal(validate(data),data)
  parent.status='todo'
  assert.throws(()=>validate(data),/Unfinished dependencies/)
  parent.status='done'
  writeFileSync(file,JSON.stringify(routes))
  assert.throws(()=>validate(data),/Unknown planned route/)
})
