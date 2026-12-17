import test from 'node:test'
import assert from 'node:assert/strict'
import { decide } from '../apps/api/src/routing.mjs'

test('smart routing keeps explicitly private routine tasks off shared providers',()=>{
  const options={shared:true,antigravity:true,claudeLimit:1}
  const models=['instinct','agy:demo','sonnet']
  for(const acceptance of ['Confidential notes','Private brief','Internal-only','PII','معلومات سرية','بيانات العملاء']){
    const task={owner:'technical-writer',title:'Write docs',acceptance}
    assert.deepEqual(decide(task,models,options,0),{tier:'sensitive',provider:'sonnet',hold:''})
    assert.equal(decide(task,['instinct'],options,0).hold,'provider')
    assert.equal(decide(task,models,options,1).hold,'budget')
    assert.equal(decide({...task,owner:'cto'},models,options,0).tier,'critical')
  }
  assert.equal(decide({owner:'qa-engineer',title:'Synthetic fixtures'},models,{...options,antigravity:false},0).provider,'instinct')
})

test('routing prioritizes risk over job title and never escalates without opt-in',()=>{
  const models=['sonnet','opus','haiku','instinct']
  const policy={shared:true,opus:false,claudeLimit:2}
  for(const [owner,title,acceptance,tier] of [
    ['software-architect','Draft API','','critical'],
    ['qa-engineer','Unit tests','Verify RBAC','critical'],
    ['technical-writer','توثيق صلاحيات المستخدم','','critical'],
    ['backend-developer','Implement alerts','Support rollback','sensitive'],
    ['devops-engineer','Set up CI','','sensitive'],
    ['business-analyst','Explore feature','','planning']
  ]){
    const task={owner,title,acceptance}
    assert.deepEqual(decide(task,models,policy,0),{provider:'sonnet',tier,hold:''})
    assert.equal(decide(task,models,{...policy,opus:true},0).provider,tier==='critical'?'opus':'sonnet')
    assert.equal(decide(task,['instinct'],policy,0).hold,'provider')
    assert.equal(decide(task,models,policy,2).hold,'budget')
  }
})
