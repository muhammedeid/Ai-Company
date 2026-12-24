import {textDispatcher} from './text-dispatch.mjs'

// One bounded in-memory aggregate per adapter and Office instance.
// Only adapter attempts are timed. No request, reply or error details survive.
export function createGateway(adapters,clock=()=>performance.now()){
  const stats=new Map()
  function circuit(id){
    const row=stats.get(id)
    const retryMs=Math.max(0,Math.ceil(row.until-clock()))
    const state=row.probing?'probing':retryMs?'paused':row.until?'ready':'closed'
    return {state,retryMs}
  }
  function isPaused(provider){
    if(provider==='saved')return false
    const id=provider==='instinct'?'instinct':provider.startsWith('agy:')?'antigravity':provider.startsWith('local:')?'local':'claude'
    return ['paused','probing'].includes(circuit(id).state)
  }
  function wrap(id,adapter=adapters[id]){
    const row=stats.get(id)??{attempts:0,active:0,failures:0,totalMs:0,streak:0,until:0,probing:false,epoch:0}
    stats.set(id,row)
    return async(...args)=>{
      const start=clock()
      if(row.probing||row.until>start)throw Error('Provider cooldown')
      const epoch=row.epoch
      row.probing=!!row.until
      // A local approval becoming stale is not an adapter outage.
      let stale=false
      const recheck=id==='instinct'?args[4]:args[0].recheck
      const guard=(...values)=>{
        try{return recheck(...values)}catch(error){stale=true;throw error}
      }
      if(id==='instinct')args[4]=guard
      else args[0]={...args[0],recheck:guard}
      row.attempts++
      row.active++
      try{
        const result=await adapter(...args)
        if(epoch===row.epoch&&!stale){
          row.streak=0
          row.until=0
        }
        return result
      }catch(error){
        row.failures++
        if(epoch===row.epoch&&!stale&&++row.streak>=3){
          row.until=clock()+60000
          row.probing=false
          row.epoch++ // Ignore late outcomes from before this pause.
        }
        throw error
      }
      finally{
        row.totalMs+=Math.max(0,clock()-start)
        if(epoch===row.epoch)row.probing=false
        row.active--
      }
    }
  }
  const request=textDispatcher({claude:wrap('claude'),instinct:wrap('instinct'),antigravity:wrap('antigravity'),local:wrap('local')})
  // Workshop sessions share the pause and the counts of the same account.
  const work=wrap('claude',adapters.work)
  function snapshot(id){
    const {attempts,active,failures,totalMs}=stats.get(id)
    const completed=attempts-active
    return {attempts,active,failures,meanMs:completed?Math.round(totalMs/completed):null}
  }
  return {request,work,snapshot,circuit,isPaused}
}
