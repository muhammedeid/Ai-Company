export const priority = ['uncertain','stale','limit','ciFailure','changes','review','sql','ci','owner','inspect','retry','saved','preview','mandate','active','blocked']

// The orchestrator is handling this task, so nothing is needed from the owner yet.
export const delegated=(report,id)=>report?.mandate?.state==='active'&&!report.mandate.asks.some(a=>a.task===id)
const asked={stuck:'limit',uncertain:'uncertain',sql:'sql',build:'ci',held:'inspect'}

// Advisory only. The worker rechecks evidence, consent and limits before any action.
// Pass only to ask about one task instead of the most urgent one.
export function nextStep(project, tasks, report, only) {
  if (report?.mandate?.state === 'active') {
    const open = tasks.filter(t => t.project === project && t.status !== 'done' && (!only || t.id === only))
    const ask = report.mandate.asks.find(a => open.some(t => t.id === a.task))
    if (ask) return {id:ask.task,action:asked[ask.kind] ?? 'owner'}
    return open.length ? {id:(open.find(t => t.id === report.current) ?? open[0]).id,action:'mandate'} : null
  }
  if (!report || report.occupied || ['running','stopping'].includes(report.state)) return null
  const local = tasks.filter(t => t.project === project && t.status !== 'done')
  const done = new Set(tasks.filter(t => t.status === 'done').map(t => t.id))
  const deliveries = new Map(report.items.map(item => [item.id,item]))
  const failures = new Map((report.recovery ?? []).map(row => [row.id,row]))
  const issues = new Set((report.issues ?? []).map(row => row.id))
  if (report.error && report.current) issues.add(report.current)
  let best = null
  for (const task of local) {
    if (only && task.id !== only) continue
    const item = deliveries.get(task.id)
    const failure = failures.get(task.id)
    const dependency = task.after.find(id => !done.has(id))
    const missing = item?.required.filter(role => !item.votes.some(v => v.role === role && v.verdict === 'approve')) ?? []
    function decide() {
      if (failure?.reason === 'pending') return 'uncertain'
      if (item?.stale) return 'stale'
      if (dependency) return 'blocked'
      if (failure) {
        if (failure.owner !== task.owner || item || task.status !== 'todo') return 'inspect'
        if (!Number.isSafeInteger(report.retryLimit) || !Number.isSafeInteger(failure.attempts) ||
            failure.attempts < 0 || failure.attempts >= report.retryLimit) return 'limit'
        return ['provider','format','unchecked','file-count','summary','readonly','content','duplicate','invalid-output'].includes(failure.reason) ? 'retry' : 'inspect'
      }
      if (issues.has(task.id)) return 'inspect'
      if (task.status === 'doing') return 'active'
      if (!item) {
        if (task.status === 'todo') return report.state === 'interrupted' ? 'inspect' : 'preview'
        return task.reason === 'Review saved kickoff reply' && !task.after.length ? 'saved' : 'inspect'
      }
      if (task.status !== 'waiting' || task.reason !== 'Review '+item.folder) return 'inspect'
      if (item.ci === 'failed') return item.ciRepair && (item.ciAttempts ?? 0) >= report.retryLimit ? 'limit' : 'ciFailure'
      if (item.changes || item.votes.some(v => v.verdict === 'changes')) return 'changes'
      if (missing.length) return 'review'
      if (item.sql && item.sql.status !== 'passed') return 'sql'
      if (item.ci != null && item.ci !== 'passed') return 'ci'
      return 'owner'
    }
    const action = decide()
    if (!best || priority.indexOf(action) < priority.indexOf(best.action)) {
      best = {id:task.id,action}
      if (action === 'blocked' && local.some(t => t.id === dependency)) best.dependency = dependency
      if (action === 'review') best.reviewers = missing
    }
  }
  return best
}
// Board reasons written by the worker name a folder. People need the meaning.
export function waitingKind(reason) {
  return /^Review projects\//.test(reason ?? '') ? 'delivery' : reason === 'Review saved kickoff reply' ? 'reply' : ''
}
