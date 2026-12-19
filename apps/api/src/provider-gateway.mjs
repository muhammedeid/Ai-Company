import {textDispatcher} from './text-dispatch.mjs'

// One bounded in-memory aggregate per adapter and Office instance.
// Only adapter attempts are timed. No request, reply or error details survive.
export function createGateway(adapters,clock=()=>performance.now()){
  const stats=new Map()
  function wrap(id){
    const row={attempts:0,active:0,failures:0,totalMs:0}
    stats.set(id,row)
    return async(...args)=>{
      const start=clock()
      row.attempts++
      row.active++
      try{return await adapters[id](...args)}
      catch(error){row.failures++;throw error}
      finally{
        row.totalMs+=Math.max(0,clock()-start)
        row.active--
      }
    }
  }
  const request=textDispatcher({claude:wrap('claude'),instinct:wrap('instinct'),antigravity:wrap('antigravity')})
  function snapshot(id){
    const {attempts,active,failures,totalMs}=stats.get(id)
    const completed=attempts-active
    return {attempts,active,failures,meanMs:completed?Math.round(totalMs/completed):null}
  }
  return {request,snapshot}
}
