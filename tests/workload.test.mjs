import test from 'node:test'
import assert from 'node:assert/strict'
import {balancedTasks} from '../apps/api/src/workload.mjs'

const row=(id,owner,after=[],status='todo')=>({id,owner,after,status})
test('specialist order accounts for other projects and only admitted work',()=>{
  const tasks=[row(1,'api'),row(2,'qa'),row(3,'qa'),row(4,'qa'),row(5,'api')]
  const board=[...tasks,row(6,'api',[],'doing'),row(7,'qa',[],'waiting')]
  const queue=[],order=[]
  for(const {task,workload} of balancedTasks(tasks,board,new Set(),new Map(),queue)){
    order.push(task.id)
    if(task.id===2)continue
    queue.push({owner:task.owner,provider:task.id===3?'saved':'sonnet',workload})
  }
  assert.deepEqual(order,[2,3,4,1,5])
  assert.deepEqual(queue.at(-1).workload,{doing:1,queued:1})
  assert.deepEqual(tasks.map(t=>t.owner),['api','qa','qa','qa','api'])
})
test('dependencies and existing work are barriers even as drafts become available',()=>{
  const tasks=[row(1,'api'),row(2,'qa',[1]),row(3,'qa',[],'waiting'),row(4,'api')]
  const ready=new Set(),queue=[]
  const iter=balancedTasks(tasks,[...tasks,row(5,'api',[],'doing')],ready,new Map([[4,{}]]),queue)
  assert.equal(iter.next().value.task.id,1)
  ready.add(1)
  assert.deepEqual(iter.next().value.workload,{doing:0,queued:0})
  assert.deepEqual([...iter],[{task:tasks[2]},{task:tasks[3]}])
})
