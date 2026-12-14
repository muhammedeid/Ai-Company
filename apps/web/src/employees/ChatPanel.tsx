import {useState,useEffect,useRef} from 'react'
import type {Translate} from '../dashboard/Projects'
import type {ProfileService,Profile,History} from './profiles'

type Props={person:Profile; service:ProfileService; t:Translate; busy:boolean; wait:(v:boolean)=>void}
export function ChatPanel({person,service,t,busy,wait}:Props) {
  const [history,update]=useState<History>()
  const [text,write]=useState('')
  const [live,mode]=useState(false)
  const [consent,allow]=useState(false)
  const [failure,fail]=useState('')
  const [attempt,reload]=useState(0)
  const log=useRef<HTMLDivElement>(null)
  const lang=t('ar','en')==='ar'?'ar':'en'
  useEffect(()=>{
    let current=true
    fail('')
    service.history(person.id).then(result=>{if(current) update(result)},()=>{if(current)fail('load')})
    return ()=>{current=false}
  },[person.id,service,attempt])
  useEffect(()=>{
    if(log.current) log.current.scrollTop=log.current.scrollHeight
  },[history])
  async function send() {
    if (!history||busy||!person.active||!text.trim()||(live&&(!history.instinct||!consent))) return
    wait(true)
    allow(false)
    fail('')
    try {
      const message=await service.send(person.id,{text:text.trim(),mode:live?'instinct':'local',lang,consent:live&&consent})
      update({...history,messages:[...history.messages,message]})
      write('')
    } catch(e) { fail(e instanceof Error?e.message:'send') }
    finally { wait(false) }
  }
  const warning=t('هيتم إرسال نص الرسالة ومعرّف الدور إلى Instinct عن طريق بوت Telegram مشترك. ممكن موظفين تانيين يشاركوا نفس سياق البوت. ما تبعتش أسرار أو بيانات خاصة.',
    'Your message and role ID go to Instinct through a shared Telegram bot. Other employees may share its context. Keep secrets and private data out.')
  return <section className="direct">
    {!history&&!failure&&<p role="status">{t('تحميل المحادثة…','Loading conversation…')}</p>}
    {history&&<>
      <div className="chat-log" ref={log} role="log" aria-label={person.name} tabIndex={0}>
        {!history.messages.length&&<p>{t('ابدأ بسؤال عن المهام الحالية.','Start by asking about current assignments.')}</p>}
        {history.messages.map(m=><div key={m.seq}>
          <p className="mine"><bdi>{m.text}</bdi></p>
          <small>{m.mode==='local'?t('حالة محلية','Local status'):'Instinct · Telegram'} · {new Date(m.at).toLocaleString(lang)}</small>
          <p dir="auto" data-testid="chat-reply">{m.reply}</p>
        </div>)}
      </div>
      <form onSubmit={e=>{e.preventDefault();void send()}}>
        <fieldset disabled={busy||!person.active}>
          <label>{t('مصدر الرد','Reply source')}
            <select data-testid="chat-mode" value={live?'instinct':'local'} onChange={e=>{mode(e.target.value==='instinct');allow(false)}}>
              <option value="local">{t('ملخّص محلي للمهام','Local assignment summary')}</option>
              <option value="instinct" disabled={!history.instinct}>Instinct · Telegram</option>
            </select>
          </label>
          <small>{live?warning:t('الرد المحلي مبني على حالة المهام فقط. المحادثة بتتسجّل محليًا.','Local replies summarize task status only. Conversation records are stored locally.')}</small>
          <label>{t('رسالتك','Message')}
            <input data-testid="chat-input" autoComplete="off" required maxLength={600} dir="auto" value={text} onChange={e=>{write(e.target.value);allow(false)}}/>
          </label>
          {live&&<label className="chat-check"><input type="checkbox" data-testid="chat-consent" checked={consent} onChange={e=>allow(e.target.checked)}/>
            {t('موافق على إرسال الرسالة دي ومعرّف الدور للبوت المشترك.','Send this message and role ID to the shared bot.')}</label>}
          <button className="primary" data-testid="chat-send" disabled={!text.trim()||(live&&!consent)}>
            {busy?t('في انتظار الرد…','Waiting for reply…'):live?t('إرسال إلى Instinct','Send to Instinct'):t('عرض الرد المحلي','Get local reply')}
          </button>
        </fieldset>
      </form>
      {!person.active&&<p>{t('الموظف موقوف حاليًا.','This employee is suspended.')}</p>}
    </>}
    {failure&&<div role="alert" className="alert">
      {failure==='load'?t('تعذّر تحميل المحادثة.','Could not load messages.'):t('تعذّر تأكيد الرد. راجع السجل قبل الإرسال من جديد.','Reply unconfirmed. Check history before resending.')}
      <button onClick={()=>{allow(false);reload(n=>n+1)}}>{t('تحديث السجل','Refresh history')}</button>
    </div>}
  </section>
}
