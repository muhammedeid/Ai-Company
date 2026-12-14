import {useEffect, useRef, useState} from 'react'
import type {Translate} from '../dashboard/Projects'

export type Clip = {audio:Blob; seconds:number}
export type Entry = {employee:string; at:number; id:string} & (
  | {kind:'voice'; clip:Clip}
  | {kind:'manual'; text:string; reply:string}
)

export async function localEntries(employee:string, entry?:Entry):Promise<Entry[]> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('ai-company-chat',1)
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('entries',{keyPath:'id'}).createIndex('employee','employee')
    }
    let blocked=false
    request.onblocked=()=>{blocked=true;reject(Error("storage"))}
    request.onerror=()=>reject(Error('storage'))
    request.onsuccess=()=>{
      const db=request.result
      if(blocked){db.close();return}
      try {
        const tx=db.transaction('entries',entry?'readwrite':'readonly')
        const table=tx.objectStore('entries')
        if(entry) table.add(entry)
        const list=table.index('employee').getAll(employee)
        tx.oncomplete=()=>resolve(list.result)
        tx.onabort=()=>reject(Error('storage'))
      } catch(e) {reject(e)}
      finally {db.close()}
    }
  })
}

const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

export function Player({clip,t,preview=false}:{clip:Clip;t:Translate;preview?:boolean}) {
  const [url,setUrl]=useState('')
  useEffect(()=>{
    const src=URL.createObjectURL(clip.audio)
    setUrl(src)
    return ()=>URL.revokeObjectURL(src)
  },[clip])
  return <div className="voice-player">
    <small>{preview?t('مراجعة التسجيل','Review recording'):t('تسجيل على الجهاز','Voice note on device')} · <bdi>{clock(clip.seconds)}</bdi></small>
    <audio data-testid={preview?'voice-preview':'voice-note'} controls preload="metadata" src={url||undefined}
      aria-label={t('تشغيل التسجيل','Play voice note')}
      onLoadedMetadata={e=>{
        const audio=e.currentTarget
        // Chromium may omit the end time from a recorded WebM.
        if(audio.duration===Infinity) {
          audio.onseeked=()=>{audio.onseeked=null;audio.currentTime=0}
          audio.currentTime=1e6
        }
      }}/>
  </div>
}

type Dictation={
  processLocally:boolean; lang:string; continuous:boolean
  onresult:((event:{resultIndex:number;results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null
  onerror:(()=>void)|null; onend:(()=>void)|null; start():void; stop():void; abort():void
}
type Engine={new():Dictation; available?:(opts:{langs:string[];processLocally:true})=>Promise<string>}
type Props={t:Translate; lang:'ar'|'en'; clip?:Clip; review:(clip?:Clip)=>void; lock:(v:boolean)=>void; append:(s:string)=>void}

export function Recorder({t,lang,clip,review,lock,append}:Props) {
  const [phase,set]=useState<'idle'|'asking'|'recording'|'stopping'>('idle')
  const [seconds,tick]=useState(0)
  const [error,fail]=useState('')
  const [engine,enable]=useState<Engine>()
  const [dictate,choose]=useState(false)
  const cancel=useRef<()=>void>(()=>{})
  const stop=useRef<()=>void>(()=>{})
  const locale=lang==='ar'?'ar-EG':'en-US'
  const supported=!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder!=='undefined'
  useEffect(()=>{
    let active=true
    const api=window as unknown as {SpeechRecognition?:Engine; webkitSpeechRecognition?:Engine}
    const ctor=api.SpeechRecognition??api.webkitSpeechRecognition
    enable(undefined)
    choose(false)
    if(ctor?.available && 'processLocally' in ctor.prototype) {
      void Promise.resolve().then(()=>ctor.available!({langs:[locale],processLocally:true})).then(status=>{
        if(active && status==='available') enable(()=>ctor)
      }).catch(()=>{})
    }
    return ()=>{active=false}
  },[locale])
  useEffect(()=>()=>cancel.current(),[])
  async function start() {
    let disposed=false
    let stream:MediaStream|undefined
    let speech:Dictation|undefined
    let timer:number|undefined
    let limit:number|undefined
    function release(){
      disposed=true
      window.clearInterval(timer)
      window.clearTimeout(limit)
      stream?.getTracks().forEach(track=>track.stop())
      if(speech) {
        speech.onend=speech.onerror=speech.onresult=null
        try {speech.abort()} catch { /* already ended */ }
      }
    }
    function close(){
      release()
      set('idle')
      lock(false)
    }
    cancel.current=release
    set('asking')
    lock(true)
    fail('')
    tick(0)
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(disposed){release();return}
      const chunks:Blob[]=[]
      const device=new MediaRecorder(stream)
      device.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)}
      device.onerror=()=>{if(!disposed){fail('mic');close()}}
      let duration=0
      const began=performance.now()
      function elapsed(){return Math.min(90,Math.ceil((performance.now()-began)/1000))}
      device.onstop=()=>{
        if(disposed) return
        const finish=()=>{
          if(disposed) return
          close()
          const audio=new Blob(chunks,{type:device.mimeType||chunks[0]?.type})
          if(audio.size) review({audio,seconds:duration||elapsed()})
          else fail('mic')
        }
        if(!speech) return finish()
        window.clearTimeout(limit)
        limit=window.setTimeout(finish,1800)
        speech.onend=finish
        try { speech.stop() } catch { finish() }
      }
      stop.current=()=>{
        if(disposed||device.state==='inactive') return
        duration=elapsed()
        set('stopping')
        device.stop()
        stream?.getTracks().forEach(track=>track.stop())
      }
      device.start()
      set('recording')
      timer=window.setInterval(()=>tick(Math.min(90,Math.floor((performance.now()-began)/1000))),250)
      limit=window.setTimeout(stop.current,90000)
      if(engine&&dictate) {
        try {
          speech=new engine()
          speech.processLocally=true
          if(speech.processLocally!==true) throw Error('local')
          speech.lang=locale
          speech.continuous=true
          speech.onerror=()=>fail('dictation')
          speech.onresult=e=>{
            for(let i=e.resultIndex;i<e.results.length;i++) append(e.results[i][0].transcript)
          }
          speech.onend=()=>{speech=undefined}
          speech.start()
        } catch {fail('dictation')}
      }
    } catch {if(!disposed){fail('mic');close()}}
  }
  return <div className="voice">
    {clip?<><Player clip={clip} preview t={t}/>
      <button type="button" data-testid="voice-discard" onClick={()=>{review();fail('')}}>{t('حذف المسودة','Discard recording')}</button></>
    :phase==='idle'?<>
      <button type="button" data-testid="voice-start" disabled={!supported} onClick={()=>void start()}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>
        </svg>{t('تسجيل صوتي','Record voice')}</button>
      {engine&&supported&&<label className="chat-check"><input type="checkbox" data-testid="voice-dictate" checked={dictate} onChange={e=>choose(e.target.checked)}/>
        {t('إملاء على الجهاز','On-device dictation')}</label>}
    </>:<>
      <span role="status" className="recording">{phase==='asking'?t('في انتظار إذن الميكروفون…','Waiting for microphone…'):
        phase==='stopping'?t('تجهيز التسجيل…','Preparing audio…'):<bdi>{clock(seconds)} / 1:30</bdi>}</span>
      {phase==='recording'&&<button type="button" data-testid="voice-stop" onClick={()=>stop.current()}>{t('إيقاف','Stop')}</button>}
      <button type="button" data-testid="voice-discard" onClick={()=>{cancel.current();set('idle');lock(false);fail('')}}>{t('إلغاء','Cancel')}</button>
    </>}
    <small>{supported?t('الصوت على الجهاز فقط. أضف نصًا لو عايز رد.','Audio stays in this browser. Add text for a reply.'):t('التسجيل غير متاح هنا.','Recording unavailable here.')}</small>
    {error&&<small role="alert">{error==='mic'?t('تعذّر التسجيل. راجع إذن الميكروفون.','Recording failed. Check microphone permission.'):t('تعذّر الإملاء. اكتب النص بنفسك.','Dictation unavailable. Type your caption.')}</small>}
  </div>
}
