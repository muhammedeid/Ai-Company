import {useEffect, useRef, useState} from 'react'
import type {Translate} from '../dashboard/Projects'

type Note = {kind:'note'|'summary'; text:string}
type Request = {kind:'review'; action:string; target:string; cost:0; diff:string}
type Decision = {kind:'decision'; review:number; decision:'approve'|'reject'}
type Message = {taskId:string} & (Note | Request | Decision)
export type Activity = {seq:number; at:number; taskId:string} &
  (Note | (Request & {revision:string; expires:number}) | Decision)
export type Batch = {cursor:number; events:Activity[]}
export interface ActivityService {
  read(cursor:number):Promise<Batch>
  revision():Promise<string>
  post(message:Message, tag?:string):Promise<Activity>
}

export function merge(previous:Activity[], incoming:Activity[]) {
  const byId = new Map(previous.map(e => [e.seq, e]))
  for (const event of incoming) byId.set(event.seq, event)
  if (byId.size === previous.length) return previous
  return [...byId.values()].sort((a,b) => a.seq - b.seq)
}

const blank = {kind:'note' as 'note'|'summary'|'review', note:'', summary:'', action:'', target:'', diff:''}
export function useActivity(service:ActivityService|undefined, tag:string, active:boolean) {
  const [drafts, setDrafts] = useState<Record<string,typeof blank>>({})
  const [events, setEvents] = useState<Activity[]>([])
  const [sending, setSending] = useState(false)
  const [connection, setConnection] = useState<'checking'|'online'|'offline'|'stale'>('checking')
  const [error, fail] = useState('')
  const [tick, restart] = useState(0)
  const [now, clock] = useState(Date.now)
  const cursor = useRef(0)
  const locked = useRef(false)

  useEffect(() => {
    if (!active || !service) {
      setConnection(active ? 'offline' : 'checking')
      return
    }
    let stopped = false
    let timer: number
    const offline = () => setConnection('offline')
    const reconnect = () => restart(n => n+1)
    async function poll(api:ActivityService) {
      try {
        if (!navigator.onLine) throw Error('offline')
        let batch: Batch
        do {
          batch = await api.read(cursor.current)
          if (stopped) return
          if (batch.cursor < cursor.current || (batch.events.length >= 100 && batch.cursor === cursor.current))
            throw Error('cursor')
          const incoming = batch.events
          setEvents(previous => merge(previous, incoming))
          cursor.current = batch.cursor
        } while (batch.events.length >= 100)
        const latest = await api.revision()
        if (!stopped) setConnection(!navigator.onLine ? 'offline' : latest === tag ? 'online' : 'stale')
      } catch {
        if (!stopped) offline()
      }
      if (!stopped) timer = window.setTimeout(() => poll(api), 4000)
    }
    setConnection('checking')
    clock(Date.now())
    const interval = window.setInterval(() => clock(Date.now()), 1000)
    window.addEventListener('offline', offline)
    window.addEventListener('online', reconnect)
    void poll(service)
    return () => {
      stopped = true
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', reconnect)
    }
  }, [active, service, tag, tick])

  function edit(id:string, patch:Partial<typeof blank>) {
    setDrafts(all => ({...all, [id]:{...(all[id] ?? blank), ...patch}}))
  }
  async function send(message:Message) {
    if (!service || !navigator.onLine || connection !== 'online' || locked.current) return
    locked.current = true
    setSending(true)
    fail('')
    try {
      const revision = message.kind === 'decision' || message.kind === 'review' ? tag : undefined
      const event = await service.post(message,revision)
      // Only the read loop advances the cursor. Other writers may have posted first.
      setEvents(previous => merge(previous,[event]))
      if (message.kind === 'review') edit(message.taskId, {action:'',target:'',diff:''})
      if (message.kind === 'summary') edit(message.taskId, {summary:''})
      if (message.kind === 'note') edit(message.taskId, {note:''})
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      if (code === '412') setConnection('stale')
      else if (code !== '400' && code !== '409') setConnection('offline')
      fail(code || 'network')
    } finally {
      locked.current = false
      setSending(false)
    }
  }
  return {events, sending, connection, error, send, edit, tag, now,
    draft:(id:string) => drafts[id] ?? blank,
    retry:() => {fail(''); restart(n => n+1)}}
}
export type WorkProps = {work:ReturnType<typeof useActivity>; t:Translate; busy:boolean; refresh:()=>void}
