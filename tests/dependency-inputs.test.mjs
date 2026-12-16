import test from 'node:test'
import assert from 'node:assert/strict'
import {dependencies} from '../apps/api/src/dependencies.mjs'

function chain(){
  const tasks=['A','B','C'].map((id,i)=>({id,project:'pilot',status:'waiting',reason:'Review '+id,after:i?[i===1?'A':'B']:[]}))
  const items=tasks.map(t=>({id:t.id,folder:t.id,files:[{path:'contract.md',hash:'initial'}]}))
  const state=()=>dependencies(tasks,items)
  for(const [i,t] of tasks.entries())items[i].inputVersion=state().version(t)
  return {tasks,items,state}
}

test('accepting an unchanged draft preserves dependent work',()=>{
  const {tasks,state}=chain()
  Object.assign(tasks[0],{status:'done',result:'Owner accepted A original'})
  assert.equal(state().stale(tasks[1]),false)
  assert.equal(state().stale(tasks[2]),false)
})

test('a changed file invalidates all descendants even if the folder stays the same',()=>{
  const {tasks,items,state}=chain()
  items[0].files[0].hash='replacement'
  assert.equal(state().stale(tasks[1]),true)
  assert.equal(state().stale(tasks[2]),true)
})

test('missing provenance requires review of pending work and preserves completed history',()=>{
  const {tasks,items,state}=chain()
  delete items[1].inputVersion
  assert.equal(state().stale(tasks[1]),true)
  tasks[1].status='done'
  assert.equal(state().stale(tasks[1]),false)
})

test('mismatched receipt and missing or cross-project parent fail closed',()=>{
  for(const override of [{reason:'Review new'},{project:'elsewhere'},{id:'D'}]){
    const {tasks,state}=chain()
    Object.assign(tasks[0],override)
    assert.equal(state().stale(tasks[1]),true)
    assert.throws(()=>state().verify(tasks[1]),/changed/)
  }
})
