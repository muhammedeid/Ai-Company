// Compare each planned model with the ones this Office launch can use.
// Room choices need an exact model, so a connected provider with another model still counts.
const names={claude:'Claude',instinct:'Instinct',antigravity:'Antigravity'}
export function providerOf(route){
  return route==='instinct'?'instinct':route.startsWith('google-')?'antigravity':'claude'
}
const usable=(rows,id)=>rows.find(row=>row.id===id&&row.enabled)?.models??[]

export function planned(task){
  const id=providerOf(task.route)
  if(id==='instinct')return ['','instinct','instinct-tg/instinct'].includes(task.modelId)?'instinct':task.modelId
  if(id==='antigravity')return 'agy:'+task.modelId
  return task.modelId||(task.route==='claude-opus'?'opus':'sonnet')
}

// Never move work to the shared Instinct bot without an explicit owner choice.
export function replacement(task,rows){
  const google=usable(rows,'antigravity')[0]
  const claude=usable(rows,'claude')
  if(providerOf(task.route)==='antigravity'&&google)return {route:task.route,modelId:google.slice(4)}
  if(claude.length)return {route:'claude-standard',modelId:claude.includes('sonnet')?'sonnet':claude[0]}
  return google?{route:'google-fast',modelId:google.slice(4)}:null
}

export function missing(tasks,rows){
  return tasks.flatMap((task,index)=>{
    if(!task.route)return []
    const id=providerOf(task.route)
    const models=usable(rows,id)
    if(models.includes(planned(task)))return []
    return [{index,name:names[id],connected:models.length>0,fix:replacement(task,rows)}]
  })
}
