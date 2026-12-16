// Read-only forecast. Never grants worker, review or release authorization.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {board} from './workflow.mjs'
import {sprintPlan} from './sprint-core.cjs'

const [, ,file]=process.argv
if(!file)throw Error('Usage: node scripts/sprint.mjs <sprint.json>')
const plan=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const data=await board()
const revisions=new Map()
const tasks=data.tasks.map(task=>{
  const revision=createHash('sha256').update(JSON.stringify(task)).digest('hex')
  revisions.set(task.id,revision)
  // Explicit owner attestation for this exact board snapshot. This
  // cannot replace artifact validation or independent release checks.
  return {...task,verified:plan.checked?.[task.id]===revision}
})
const report=sprintPlan(plan,tasks)
const pending=[...report.rows,...report.external].filter(r=>r.state==='verify')
console.log(JSON.stringify({...report,awaitingOwnerCheck:Object.fromEntries(
  pending.map(r=>[r.id,revisions.get(r.id)])
)},null,2))
