// Project the approved order without moving jobs or exposing prompts.
// Levels describe dependencies and specialist contention, not actual concurrency.
export function executionPlan(queue) {
  const byTask = new Map()
  const byOwner = new Map()
  const counts = new Map()
  const levels = new Map()
  const queued = new Set(queue.map(row => row.id))
  const steps = []
  let saved = 0
  for (const {id,owner,provider,after} of queue) {
    const parents = []
    const inputs = []
    for (const dep of new Set(after)) {
      if (byTask.has(dep)) parents.push(byTask.get(dep))
      else if (queued.has(dep)) return null
      else inputs.push(dep)
    }
    const sameTask = byTask.get(id)
    const sameOwner = byOwner.get(owner)
    const before = new Set([...parents,sameTask,sameOwner].filter(Boolean))
    const level = 1 + Math.max(0,...Array.from(before,s => s.level))
    const step = {number:steps.length+1,id,owner,provider,level,inputs,
      waits:Array.from(before,s => s.number).sort((a,b)=>a-b)}
    steps.push(step)
    byTask.set(id,step)
    byOwner.set(owner,step)
    if (!levels.has(level)) levels.set(level,[])
    levels.get(level).push(step.number)
    if (provider === 'saved') saved++
    else counts.set(provider,(counts.get(provider)??0)+1)
  }
  return {steps,saved,calls:steps.length-saved,tasks:byTask.size,
    providers:Array.from(counts,([name,count])=>({name,count})),
    independent:Array.from(levels.values()).filter(group=>group.length>1)}
}
