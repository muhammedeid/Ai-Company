// Server policy. An adapter is never selected by a client command or file path.
const define=(id,transport,shared=false,calls=1)=>Object.freeze({
  id,transport,shared,mode:id==='local-reuse'?'reuse':calls>1?'files':'text',
  maxCalls:id==='local-reuse'?0:calls,commandAccess:false,workspaceWrite:calls>1
})
const local=define('local-reuse','local')
const claude=define('claude-restricted','cli')
const workshop=define('claude-workshop','cli',false,3)
const reading=define('claude-reading','cli')
const agy=define('antigravity-plan','cli')
const own=define('local-model','http')
const instinct=define('instinct-shared','http',true)

export function executionFor(provider,requested='auto'){
  let plan
  if(provider==='saved')plan=local
  else if(['sonnet','haiku','opus'].includes(provider))plan=claude
  else if(provider==='instinct')plan=instinct
  else if(typeof provider==='string' && provider===provider.trim() &&
          /^agy:[a-zA-Z0-9][a-zA-Z0-9 ._()-]{0,79}$/.test(provider))plan=agy
  else if(typeof provider==='string' && /^local:[a-zA-Z0-9][\w.:/-]{0,99}$/.test(provider))plan=own
  if(!plan || (requested!=='auto' && requested!==plan.id))throw Error('Unavailable execution policy')
  return plan
}

export function planQueue(queue){
  return queue.map(row=>({...row,execution:row.workshop&&executionFor(row.provider)===claude?row.workshop==='write'?workshop:reading:executionFor(row.provider)}))
}
