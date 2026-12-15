import test from 'node:test'
import assert from 'node:assert/strict'
import { decide } from '../apps/api/src/routing.mjs'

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
