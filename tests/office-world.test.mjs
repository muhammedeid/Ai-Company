import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { path } from '../scripts/common.mjs'
import { blocks, breaks, desks, door, meetings, moments, ownerDesk, place, route, visitors } from '../apps/web/src/world/plan.mjs'

const employees = Object.keys(desks).map(id => ({ id }))
const task = (id, owner, status, extra = {}) => ({ id, owner, status, project:'demo', title:id, after:[], ...extra })
const at = (list, rest = {}) => place({ employees, tasks:list, ...rest })

test('every profile has its own desk', () => {
  const profiles = readdirSync(path('office/agents')).map(name => name.replace('.md',''))
  assert.deepEqual(Object.keys(desks).sort(), profiles.sort())
  assert.equal(new Set(Object.values(desks).map(d => d.x + ':' + d.z)).size, 14)
})

test('people can walk between all places without crossing furniture', () => {
  const places = [door, ownerDesk, ...Object.values(desks), ...meetings.flat(), ...visitors, ...breaks]
  for (const from of places) for (const to of [door, meetings[0][5], meetings[1][0], visitors[6], breaks[0], desks['qa-engineer']]) {
    const steps = route(from, to)
    assert.deepEqual(steps.at(-1), { x:to.x, z:to.z })
    // The first and last steps leave and enter a chair.
    for (let i = 1; i < steps.length - 1; i++) {
      const [a, b] = [steps[i-1], steps[i]]
      for (let k = 0; k <= 20; k++) {
        const x = a.x + (b.x-a.x)*k/20, z = a.z + (b.z-a.z)*k/20
        assert.ok(!blocks.some(([x1,z1,x2,z2]) => x > x1 && x < x2 && z > z1 && z < z2), JSON.stringify([from,to,x,z]))
      }
    }
  }
})

test('positions follow the board, not a random activity', () => {
  const idle = at([])
  assert.ok(Object.values(idle).every(p => p.mode === 'free'))
  const now = at([task('T1','backend-developer','doing'), task('T2','frontend-developer','waiting'), task('T3','cto','todo'), task('T4','qa-engineer','done')])
  assert.deepEqual(['backend-developer','frontend-developer','cto','qa-engineer'].map(id => now[id].mode), ['work','owner','free','free'])
  assert.deepEqual(now['frontend-developer'].spot, visitors[0])
})

test('an active run seats the author and brings the reviewer to their desk', () => {
  const tasks = [task('T1','frontend-developer','waiting')]
  const run = actor => at(tasks, { reports:{ demo:{ state:'running', current:'T1', actor, items:[], queue:[] } } })
  assert.equal(run('frontend-developer')['frontend-developer'].mode, 'live')
  const review = run('code-reviewer')
  assert.equal(review['code-reviewer'].mode, 'review')
  assert.equal(review['code-reviewer'].partner, 'frontend-developer')
  assert.ok(Math.abs(review['code-reviewer'].spot.x - desks['frontend-developer'].x) < 2)
  const stopped = at(tasks, { reports:{ demo:{ state:'complete', current:'T1', actor:'code-reviewer', items:[], queue:[] } } })
  assert.equal(stopped['code-reviewer'].mode, 'free')
})

test('an open task room gathers its members without pulling busy people', () => {
  const tasks = [task('T1','frontend-developer','doing'), task('T2','qa-engineer','doing')]
  const rooms = [{ id:'T1', lead:'frontend-developer', participants:['frontend-developer','ui-ux-designer','qa-engineer'] }]
  const now = at(tasks, { rooms })
  assert.deepEqual(['frontend-developer','ui-ux-designer','qa-engineer'].map(id => now[id].mode), ['meeting','meeting','work'])
  assert.equal(at([{ ...tasks[0], status:'done' }], { rooms })['ui-ux-designer'].mode, 'free')
  assert.equal(at(tasks, { rooms:[{ ...rooms[0], participants:['frontend-developer'] }] })['frontend-developer'].mode, 'work')
})

test('suspended staff are away and crowded waits stay on the floor', () => {
  assert.equal(at([], { off:['cto'] }).cto.mode, 'off')
  const all = at(employees.map(({ id }, i) => task('T' + i, id, 'waiting')))
  assert.equal(new Set(Object.values(all).map(p => p.spot.x + ':' + p.spot.z)).size, 14)
  assert.ok(Object.values(all).every(p => p.mode === 'owner'))
})

test('only real board transitions create a moment', () => {
  const before = [task('T1','cto','doing'), task('T2','cto','waiting'), task('T3','cto','todo')]
  const after = [task('T1','cto','waiting'), task('T2','cto','done'), task('T3','cto','doing'), task('T9','cto','done')]
  assert.deepEqual(moments(before, after).map(m => m.kind + m.task), ['deliveryT1','acceptedT2'])
  assert.deepEqual(moments(after, after), [])
})

test('work the orchestrator handles does not queue at the owner',()=>{
  const employees=[{id:'technical-writer'},{id:'frontend-developer'}]
  const tasks=[{id:'T001',project:'p',owner:'technical-writer',status:'waiting'},{id:'T002',project:'p',owner:'frontend-developer',status:'waiting'}]
  const result=place({employees,tasks,reports:{p:{state:'idle',mandate:{state:'active',asks:[{task:'T002'}]}}}})
  assert.equal(result['technical-writer'].mode,'work')
  assert.equal(result['frontend-developer'].mode,'owner')
})
