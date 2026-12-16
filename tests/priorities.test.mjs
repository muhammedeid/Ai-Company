import {priorities} from '../scripts/priorities.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const staff=new Map([['dev',{active:true}],['off',{active:false}]])
const task=(id,after=[],status='todo')=>({id,after,status,owner:'dev',project:'company'})
const data={projects:[{id:'company'},{id:'pilot'},{id:'old',archived:true}],tasks:[
  task('a'),task('b'),task('c',['b']),task('d',['c','a']),task('e',[],'waiting'),
  {...task('f'),owner:'off'},{...task('g',[],'doing'),project:'pilot'}
]}
test('company report keeps pilots out but counts their occupied slots',()=>{
  const {available,ranked}=priorities(data,'company',staff,2)
  assert.equal(available,1)
  assert.equal(ranked.length,6)
  assert.deepEqual(ranked.filter(x=>x.state==='ready').map(x=>x.task.id),['b','a'])
  assert.equal(ranked.find(x=>x.task.id==='b').depth,2)
  assert.equal(ranked.find(x=>x.task.id==='a').unlocks,0)
  assert.equal(ranked.find(x=>x.task.id==='f').state,'inactive')
  assert.deepEqual(ranked.find(x=>x.task.id==='d').needs,['c','a'])
  assert.equal(priorities(data,'pilot',staff,1).available,0)
  assert.throws(()=>priorities(data,'old',staff,2))
})
