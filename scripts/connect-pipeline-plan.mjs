// Run from the repository root. Default is a preview only.
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const path = 'apps/api/src/planner.mjs'
const original = readFileSync(path,'utf8')
const eol = original.includes('\r\n') ? '\r\n' : '\n'
let code = original.replaceAll('\r\n','\n')
const hook = "import { addPipelineWork, finishPipelinePlan } from './pipeline-plan.mjs'"
if (code.includes(hook)) {
  if (!code.includes('const pipelinePlan = addPipelineWork(') || !code.includes('return finishPipelinePlan(')) throw Error('Partial integration')
  console.log('Pipeline planner already integrated')
} else {
  function replaceOnce(from,to) {
    if (code.split(from).length !== 2) throw Error('Unexpected planner version near '+from)
    code = code.replace(from,to)
  }
  replaceOnce("function offline({ brief, lang }) {",hook+"\n\nexport function offline({ brief, lang }) {")
  replaceOnce("  const api = /api|backend|database|server|","  const serviceBrief = brief.replace(/\\bazure\\s*devops\\s+server\\b/ig, 'Azure DevOps')\n  const api = /api|backend|database|server|")
  replaceOnce("stack/i.test(brief)\n  if (api)", "stack/i.test(serviceBrief)\n  if (api)")
  const opsStart = code.indexOf("  if (ops) add('devops-engineer',")
  const dbStart = code.indexOf("  if (/sql|database",opsStart)
  if (opsStart < 0 || dbStart <= opsStart) throw Error('Unexpected task order')
  const opsBlock = code.slice(opsStart,dbStart)
  replaceOnce(opsBlock,'')
  const fallback = "  if (tasks.length === 1) add('software-architect',"
  replaceOnce(fallback,opsBlock+fallback)
  replaceOnce("  if (ops) add('devops-engineer',",`  const pipelinePlan = addPipelineWork({brief, ops, tasks, say, add, subject})
  if (ops && !pipelinePlan.delivery) add('devops-engineer',`)
  replaceOnce("  return { tasks, questions:[\n    say('Which user",`  if (pipelinePlan.delivery) return finishPipelinePlan(pipelinePlan,tasks,work,say)
  return { tasks, questions:[
    say('Which user`)
  const result = spawnSync(process.execPath,['--input-type=module','--check'],{input:code,encoding:'utf8'})
  if (result.status !== 0) throw Error(result.stderr || 'Syntax check failed')
  await import('../apps/api/src/pipeline-plan.mjs')
  if (process.argv[2] === '--apply') {
    if (readFileSync(path,'utf8') !== original) throw Error('Planner changed during verification')
    const backup = path+'.pre-pipeline.bak'
    try {
      writeFileSync(backup,original,{flag:'wx'})
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (readFileSync(backup,'utf8') !== original) throw Error('Existing backup differs from planner')
    }
    writeFileSync(path,code.replaceAll('\n',eol))
    console.log('Updated planner. Restart the office after testing.')
  } else console.log('Planner compatible. Pass --apply to update.')
}
