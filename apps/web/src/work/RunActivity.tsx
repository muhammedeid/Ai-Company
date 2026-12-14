import {useMemo,useState} from 'react'
import type {RunService} from './Run'
import type {Translate} from '../dashboard/Projects'

type Entry={key:string; task:string; provider:string; action:'draft'|'review'; at:number; result:'pending'|'received'|'failed'}

// Per unlocked tab only. Never capture file names, code, replies or tokens.
export function useRuns(service?:RunService) {
  const [events,update]=useState<Entry[]>([])
  const tracked=useMemo<RunService|undefined>(()=>service&&({
    info:id=>service.info(id),
    async send(task,body){
      const key=crypto.randomUUID()
      const event:Entry={key,task,at:Date.now(),provider:body.provider,action:body.action,result:'pending'}
      update(rows=>[event,...rows].slice(0,12))
      const settle=(result:Entry['result'])=>update(rows=>rows.map(row=>row.key===key?{...row,result}:row))
      try {
        const response=await service.send(task,body)
        settle('received')
        return response
      } catch(error) {
        settle('failed')
        throw error
      }
    }
  }),[service])
  return {tracked,events,pending:events.some(row=>row.result==='pending')}
}

export function RunActivity({events,t}:{events:Entry[];t:Translate}) {
  if(!events.length)return null
  const labels={pending:t('في انتظار الرد','Waiting'),received:t('وصل الرد','Reply received'),failed:t('الرد غير مؤكد','Unconfirmed')}
  const latest=events[0]
  return <details className="run-activity" data-testid="run-activity">
    <summary>{t('نشاط الملفات في الجلسة','File activity this session')} · {latest.task} · {labels[latest.result]}</summary>
    <ol>{events.map(e=><li key={e.key}>
      <time>{new Date(e.at).toLocaleTimeString()}</time> · <bdi>{e.task}</bdi> · {e.action==='draft'?t('تعديل','Draft'):t('مراجعة','Review')} · <bdi>{e.provider}</bdi> · {labels[e.result]}
    </li>)}</ol>
  </details>
}
