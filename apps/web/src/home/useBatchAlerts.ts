import {useCallback,useEffect,useRef,useState} from 'react'
import type {WorkerService} from '../rooms/Worker'
import {ended,inBatch} from './alerts.mjs'

// Watches batches for as long as the workspace is open. Every project is read once
// after sign-in. Only running ones are read again, and polling stops with the last.
export function useBatchAlerts(service:WorkerService|undefined,ids:string[],ring:(project:string)=>void){
  const [alerts,set]=useState<string[]>([])
  const record=useRef<(id:string,state:string)=>void>(()=>{})
  const latest=useRef({ids,ring})
  latest.current={ids,ring}
  useEffect(()=>{
    if(!service)return
    let alive=true
    let timer:number|undefined
    const states:Record<string,string>={}
    const failures:Record<string,number>={}
    function schedule(){
      if(alive&&timer===undefined&&Object.values(states).some(inBatch))timer=window.setTimeout(poll,5000)
    }
    function observe(id:string,state:string){
      if(!alive)return
      const done=ended(states,{[id]:state}).length>0
      states[id]=state
      failures[id]=0
      if(done){set(rows=>[...rows.filter(row=>row!==id),id]);latest.current.ring(id)}
      else if(inBatch(state))set(rows=>rows.includes(id)?rows.filter(row=>row!==id):rows)
      schedule()
    }
    async function poll(){
      await Promise.all(Object.keys(states).filter(id=>inBatch(states[id])).map(async id=>{
        try{observe(id,(await service!.status(id)).state)}
        catch{
          // Give up after about a minute of failed reads instead of retrying forever.
          failures[id]=(failures[id]??0)+1
          if(failures[id]>=12)delete states[id]
        }
      }))
      timer=undefined
      schedule()
    }
    record.current=observe
    for(const id of latest.current.ids)service.status(id).then(next=>{if(states[id]===undefined)observe(id,next.state)},()=>{})
    return ()=>{alive=false;clearTimeout(timer)}
  },[service])
  const waiting=alerts.length>0
  useEffect(()=>{
    if(!waiting)return
    const title=document.title
    document.title='● '+title
    return ()=>{document.title=title}
  },[waiting])
  const observe=useCallback((id:string,state:string)=>record.current(id,state),[])
  const dismiss=useCallback((id:string)=>set(rows=>rows.filter(row=>row!==id)),[])
  return {alerts,observe,dismiss}
}
