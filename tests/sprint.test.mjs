import test from 'node:test'
import assert from 'node:assert/strict'
import {sprintPlan} from '../scripts/sprint-core.cjs'

function checks(sprintPlan,check){
  const config={"goal":"Deliver compatible notification migrations","start":"2026-12-16T00:00:00Z","end":"2026-12-30T00:00:00Z","capacity":5,"stories":[{"id":"US1","value":"As an operator I can enable notifications without breaking existing data","acceptance":"Migrate and roll back against the actual baseline with passing CI and independent review","points":5,"tasks":["T020","T029"]}]}
  const now=Date.parse(config.start)
  const tasks=[{id:'T020',status:'todo'},{id:'T029',after:['T020'],status:'todo'}]
  const run=(opts={},time=now)=>sprintPlan({...config,...opts},tasks,time)
  check(run().next.join()==='T020','dependency')
  check(run({},now-1).next.length===0,'before start')
  check(run({capacity:4}).backlog.join()==='US1','whole story')
  check(run({stories:[{...config.stories[0],tasks:['T029']}]}).external[0].id==='T020','external blocker')
  tasks[0].status='done'
  check(run().next.length===0,'missing verification')
  tasks[0].verified=true
  check(run().next.join()==='T029','unblocked')
  tasks[1].ci={status:'failed'}
  tasks[1].verified=true
  tasks[1].status='done'
  config.stories[0].accepted=true
  check(run().increment.length===0,'failed CI')
  check(run({},Date.parse(config.end)).backlog.join()==='US1','carry over')
  tasks[1].ci.status='passed'
  check(run().increment.join()==='US1','accepted increment')
  tasks[0].after=['T029']
  let cycle=false
  try{run()}catch(e){cycle=/Circular/.test(e.message)}
  check(cycle,'cycle')
}

test('Sprint forecast and review',()=>checks(sprintPlan,assert.ok))
