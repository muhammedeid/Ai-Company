// Office Antigravity integration v1
import {ExecutionNotice} from '../ExecutionNotice'
import {useState,useEffect,useRef} from 'react'
import type {Translate} from '../dashboard/Projects'
import type {ProfileService,Profile,History} from './profiles'

import {Recorder, Player, localEntries, type Clip, type Entry} from './Voice'
import type {Chat} from './profiles'
import './chat.css'

type Props={person:Profile; service:ProfileService; t:Translate; busy:boolean; wait:(v:boolean)=>void}
export function ChatPanel(props:Props) {
  return <Conversation key={props.person.id} {...props}/>
}
function Conversation({person,service,t,busy,wait}:Props) {
  const [history,update]=useState<History>()
  const [text,write]=useState('')
  const [source,mode]=useState<Chat['mode']|'manual'>('local')
  const [clip,review]=useState<Clip>()
  const [recording,lock]=useState(false)
  const [entries,list]=useState<Entry[]>([])
  const [reply,paste]=useState('')
  const [copied,copy]=useState('')
  const [pending,show]=useState('')
  const [refreshing,refresh]=useState(true)
  const [consent,allow]=useState(false)
  const [failure,fail]=useState('')
  const [storageError,setStorageError]=useState(false)
  const [attempt,reload]=useState(0)
  const log=useRef<HTMLDivElement>(null)
  const lang=t('ar','en')==='ar'?'ar':'en'
  const manual=source==='manual'
  const google=source==='antigravity'
  const remote=google||source==='instinct'||source==='claude'
  const prompt=text.trim()
  const voiceOnly=clip&&!prompt
  const modelId=google?history?.antigravity:history?.claude
  const ready=!!history&&!busy&&!refreshing&&!recording&&person.active&&(
    voiceOnly||!!prompt&&(manual?!!reply.trim():!remote||consent&&!!(source==='instinct'?history.instinct:modelId))
  )
  useEffect(()=>{
    let current=true
    void localEntries(person.id).then(items=>{if(current){list(items);setStorageError(false)}},()=>{if(current)setStorageError(true)})
    return ()=>{current=false}
  },[person.id,attempt])
  useEffect(()=>{
    let current=true
    fail('')
    refresh(true)
    service.history(person.id).then(result=>{if(current){update(result);allow(false)}},()=>{if(current)fail('load')})
      .finally(()=>{if(current)refresh(false)})
    return ()=>{current=false}
  },[person.id,service,attempt])
  useEffect(()=>{
    if(log.current) log.current.scrollTop=log.current.scrollHeight
  },[history,entries,pending])
  function changed(){
    allow(false)
    copy('')

  }
  async function send() {
    if(!history||!ready) return
    wait(true)
    allow(false)
    fail('')
    let saving=true
    const local=()=>({employee:person.id,id:crypto.randomUUID(),at:Date.now()})
    try {
      if(clip) {
        list(await localEntries(person.id,{...local(),kind:'voice',clip}))
        review(undefined)
      }
      if(!prompt) return
      if(source==='manual') {
        list(await localEntries(person.id,{...local(),kind:'manual',text:prompt,reply:reply.trim()}))
      } else {
        saving=false
        show(prompt)
        const message=await service.send(person.id,{text:prompt,mode:source,lang,consent:remote&&consent,
          ...((google||source==='claude')&&modelId?{modelId}:{})})
        update({...history,messages:[...history.messages,message]})
      }
      write('')
      paste('')
      changed()
    } catch {fail(saving?'storage':'send')}
    finally {show('');wait(false)}
  }
  const timeline=[...(history?.messages??[]).map(m=>({...m,kind:'server' as const,id:String(m.seq)})),...entries]
    .sort((a,b)=>a.at-b.at)
  const waiting=t('في انتظار الرد…','Waiting for reply…')
  const manualLabel=t('رد لصقته بنفسك','Manually pasted reply')
  const warning=t('هيتم إرسال نص الرسالة ومعرّف الدور إلى Instinct عن طريق بوت Telegram مشترك. ممكن موظفين تانيين يشاركوا نفس سياق البوت. ما تبعتش أسرار أو بيانات خاصة.',
    'Your message and role ID go to Instinct through a shared Telegram bot. Other employees may share its context. Keep secrets and private data out.')
  const guidance=google?t('راجع الحصة واقفل الاستخدام المدفوع قبل الإرسال.','Check quota and disable extra usage before sending.'):source==='instinct'?warning:source==='claude'?
    t('هيتبعت النص ومعرّف الدور بس لـ Claude من حسابك. راجع حدود الاستخدام وعطّل الاستخدام الإضافي قبل الإرسال.','Only text and role ID go to Claude via your account. Check your quota and disable extra usage before sending.'):
    manual?t('انسخ النص لـ Claude أو agy والصق الرد هنا. الاتنين هيتحفظوا في المتصفح بس.','Copy your text to Claude or agy and paste the reply here. Both are saved only in this browser.'):
    t('الرد المحلي مبني على حالة المهام فقط. المحادثة بتتسجّل محليًا.','Local replies summarize task status only. Conversation records are stored locally.')
  return <section className="direct chat">
    {!history&&!failure&&<p role="status">{t('تحميل المحادثة…','Loading conversation…')}</p>}
    {history&&<>
      <div className="chat-log" ref={log} role="log" aria-label={person.name} tabIndex={0}>
        {!timeline.length&&!pending&&<p>{t('ابدأ بسؤال عن المهام الحالية.','Start by asking about current assignments.')}</p>}
        {timeline.map(m=><div className="exchange" key={m.id}>
          {m.kind==='voice'?<Player clip={m.clip} t={t}/>:<p className="mine"><bdi>{m.text}</bdi></p>}
          <small>{m.kind==='voice'?t('خاص','Private'):m.kind==='manual'?manualLabel:
            m.mode==='local'?t('حالة محلية','Local status'):m.mode==='antigravity'?'Antigravity':m.mode==='claude'?'Claude':'Instinct · Telegram'} · {new Date(m.at).toLocaleString(lang)}</small>
          {m.kind!=='voice'&&<p dir="auto" data-testid={m.kind==='manual'?'chat-manual-reply':'chat-reply'}>{m.reply}</p>}
        </div>)}
        {pending&&<div className="exchange"><p className="mine"><bdi>{pending}</bdi></p><small className="pending" role="status">{waiting}</small></div>}
      </div>
      <form onSubmit={e=>{e.preventDefault();void send()}}>
        <fieldset disabled={busy||!person.active||refreshing}>
          <label>{t('مصدر الرد','Reply source')}
            <select data-testid="chat-mode" disabled={recording} value={source} onChange={e=>{mode(e.target.value as typeof source);changed()}}>
              <option value="local">{t('ملخّص محلي للمهام','Local assignment summary')}</option>
              <option value="instinct" disabled={!history.instinct}>Instinct · Telegram</option>
              <option value="claude" disabled={!history?.claude}>Claude CLI {history?.claude}</option>
              <option value="antigravity" disabled={!history?.antigravity}>Antigravity {history?.antigravity}</option>
              <option value="manual">{t('نسخ ولصق يدوي','Manual copy and paste')} · Claude / agy</option>
            </select>
          </label>
          <small>{guidance}</small>
          <Recorder t={t} lang={lang} clip={clip} review={review} lock={v=>{lock(v);allow(false)}}
            append={s=>{write(old=>(old+' '+s).trim().slice(0,600));changed()}}/>
          <label>{clip?t('نص اختياري للرد','Optional caption for a reply'):t('رسالتك','Message')}
            <input data-testid="chat-input" autoComplete="off" required={!clip} maxLength={600} dir="auto" value={text} onChange={e=>{write(e.target.value);changed()}}/>
          </label>
          {manual&&!voiceOnly&&<div className="manual">
            <button type="button" data-testid="chat-copy" disabled={!prompt||recording} onClick={async()=>{
              try{await navigator.clipboard.writeText(prompt);copy('ok')}catch{copy('error')}
            }}>{t('نسخ النص','Copy text')}</button>
            {copied&&<small role="status">{copied==='ok'?t('تم النسخ','Copied'):t('حدد النص وانسخه يدويًا.','Select and copy manually.')}</small>}
            <label>{manualLabel}<textarea dir="auto" data-testid="chat-paste" maxLength={10000} value={reply} onChange={e=>paste(e.target.value)}/></label>
          </div>}
          {remote&&!voiceOnly&&<ExecutionNotice id={google?'antigravity-plan':source==='instinct'?'instinct-shared':'claude-restricted'} t={t}/>}
          {remote&&!voiceOnly&&<label className="chat-check"><input type="checkbox" data-testid="chat-consent" disabled={recording} checked={consent} onChange={e=>allow(e.target.checked)}/>
            {google?t('إرسال الرسالة والدور إلى ','Send text and role to ')+modelId:source==='claude'?t('موافق على إرسال النص ومعرّف الدور لـ Claude','Send this text and role ID to Claude')+' · '+modelId:
              t('موافق على إرسال الرسالة دي ومعرّف الدور للبوت المشترك.','Send this message and role ID to the shared bot.')}</label>}
          <button className="primary" data-testid="chat-send" disabled={!ready}>
            {busy?waiting:voiceOnly?t('حفظ التسجيل هنا','Save voice note here'):manual?t('حفظ المحادثة هنا','Save exchange here'):
              google?t('إرسال إلى Antigravity','Send to Antigravity'):source==='claude'?t('إرسال إلى Claude','Send to Claude'):source==='instinct'?t('إرسال إلى Instinct','Send to Instinct'):t('عرض الرد المحلي','Get local reply')}
          </button>
        </fieldset>
      </form>
      {!person.active&&<p>{t('الموظف موقوف حاليًا.','This employee is suspended.')}</p>}
    </>}
    {storageError&&<div role="alert" className="alert">
      {t('تعذّر تحميل التسجيلات والردود المحفوظة في المتصفح.','Could not load recordings and replies from browser storage.')}
      <button disabled={busy||recording} onClick={()=>reload(n=>n+1)}>{t('إعادة المحاولة','Retry')}</button>
    </div>}
    {failure&&<div role="alert" className="alert">
      {failure==='storage'?t('تعذّر الحفظ في المتصفح. راجع المساحة المتاحة.','Could not save in this browser. Check available storage.'):failure==='load'?t('تعذّر تحميل المحادثة.','Could not load messages.'):t('تعذّر تأكيد الرد. راجع السجل قبل الإرسال من جديد.','Reply unconfirmed. Check history before resending.')}
      <button onClick={()=>{allow(false);reload(n=>n+1)}}>{t('تحديث السجل','Refresh history')}</button>
    </div>}
  </section>
}
