// Office Antigravity integration v1
import {RouteReason,type Policy} from '../RouteReason'
import {ExecutionNotice,type Execution} from '../ExecutionNotice'
import {RoomDefault} from '../Providers'
import {useContext,useEffect,useRef,useState} from 'react'
import type {Task,Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import {LoginCheck,type LoginStatus} from './LoginCheck'
import {Conference,Attendee} from './Conference'
import './room.css'

type RoomState={
  suggestion?:{provider:string;policy?:Policy;tier:'routine'|'planning'|'implementation'|'sensitive'|'critical'}|null
  started?:{actor:string;provider:string;at:number}
  start:{reason:'ready'|'answered'|'paused'|'inactive'|'capacity'|'dependencies';blocked:string[];handoff?:{outcomes:{id:string;result:string}[];omitted:string[]};status:string}
  revision:string; participants:string[]; lead:string; providers:string[]; remaining:number
  events:{actor:string;text:string;kind:string;at:number}[]
}
type Kind='start'|'note'|'invite'|'handoff'|'manual'|'ask'|'review'
type Message={
  revision:string; kind:Kind; target:string; text:string
  provider:string; consent:boolean; reference:string
}
export type RoomPreview={execution:Execution;prompt:string;omitted:number;latestReplyMissing:boolean}
export interface RoomService {
  checkLogin():Promise<LoginStatus>
  info(id:string):Promise<RoomState>
  preview(id:string,body:Message):Promise<RoomPreview>
  send(id:string,body:Message):Promise<RoomState>
}
type Props={connect?:()=>void;pin?:()=>void;activity?:{task:string;actor:string;key:string}|undefined;task:Task;t:Translate;data:Snapshot;service:RoomService;reference:string;refresh:()=>Promise<void>}

// Format inline emphasis as text nodes. Never inject model-provided HTML.
function Reply({text}:{text:string}) {
  return <>{text.split(/(\*\*[^*\n]+\*\*)/g).map((part,i)=>
    i%2?<strong key={i}>{part.slice(2,-2)}</strong>:part)}</>
}

export function Room(props:Props){
  return <Meeting key={props.task.id} {...props}/>
}

function Meeting({connect,pin,activity,task,t,data,service,reference,refresh}:Props){
  const [room,setRoom]=useState<RoomState>()
  const [busy,wait]=useState(true)
  const [error,fail]=useState('')
  const [kind,choose]=useState<Kind>('ask')
  const [target,pick]=useState('')
  const [text,write]=useState('')
  const [provider,route]=useState('')
  const [preview,show]=useState<RoomPreview & {key:string}>()
  const [consent,approve]=useState(false)
  const [motion,animate]=useState({id:'',from:'',kind:'',revision:''})
  const [manualPending,sending]=useState('')
  const pending=manualPending||(activity?.task===task.id?activity.actor:'')
  const sheet=useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const paper=sheet.current
    const table=paper?.parentElement
    if(!paper||!table||!['review','handoff'].includes(motion.kind)||motion.from===motion.id||
       window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const seats=Array.from(table.querySelectorAll<HTMLElement>('[data-seat]'))
    const from=seats.find(el=>el.dataset.seat===motion.from)?.getBoundingClientRect()
    const to=seats.find(el=>el.dataset.seat===motion.id)?.getBoundingClientRect()
    if(!from||!to)return
    const base=table.getBoundingClientRect()
    const at=(x:number,y:number,angle:number)=>'translate('+(x-base.left-14)+'px,'+(y-base.top-16)+'px) rotate('+angle+'deg)'
    const x=from.left+from.width/2,y=from.top+from.height*.54,u=to.left+to.width/2,v=to.top+to.height*.54
    const flight=paper.animate([
      {transform:at(x,y,12),opacity:0},
      {transform:at(x,y,12),opacity:1,offset:.15},
      {transform:at((x+u)/2,(y+v)/2-32,-8),opacity:1},
      {transform:at(u,v,6),opacity:1,offset:.85},
      {transform:at(u,v,0),opacity:0}
    ],{duration:950,easing:'ease-in-out'})
    return ()=>flight.cancel()
  },[motion])
  const log=useRef<HTMLDivElement>(null)

  useEffect(()=>{
    let active=true
    reset()
    service.info(task.id).then(result=>{
      if(active){
        setRoom(result)
        route('')
      }
    },()=>{if(active)fail('load')}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[task.id,service,task.modelId,task.route,data,activity?.key])
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight
  },[room])
  function reset(){show(undefined);approve(false)}
  useEffect(reset,[reference])

  const labels={
    note:t('ملاحظة محلية','Local note'),invite:t('دعوة زميل','Invite teammate'),
    handoff:t('تسليم قيادة الغرفة','Hand off room lead'),manual:t('رد منسوخ','Pasted reply'),
    ask:t('اسأل موظف','Ask employee'),review:t('طلب مراجعة','Request review')
  }
  const events:Record<string,string>={...labels,assessment:t('نتيجة المراجعة','Review decision'),delivery:t('ملفات للمراجعة','Files ready for review'),start:t('بدء المهمة','Start task'),assignment:t('التكليف','Assignment'),reply:t('رد المزوّد','Provider reply')}
  const name=(id:string)=>id==='Owner'?t('المالك','Owner'):data.employees.find(e=>e.id===id)?.role??id
  const people=room?.participants??[]
  const [first,turn]=useState(0)
  useEffect(()=>{
    if(!room||!pending||manualPending||!people.includes(pending))return
    turn(Math.floor(people.indexOf(pending)/3))
    animate({id:pending,from:task.owner,kind:'review',revision:room.revision})
  },[room,pending,manualPending,task.owner])
  const page=Math.min(first,Math.max(0,Math.floor((people.length-1)/3)))
  const seats=people.slice(page*3,page*3+3)
  const starting=kind==='start'
  const choices=starting?[task.owner]:kind==='invite'?data.employees.map(e=>e.id).filter(id=>!people.includes(id)):
    people.filter(id=>kind!=='handoff'||id!==room?.lead)
  const recipient=kind==='note'?'':choices.includes(target)?target:
    choices.find(id=>id===room?.lead)??choices[0]??''
  const external=starting||kind==='ask'||kind==='review'
  const google=!!task.route?.startsWith('google-')&&!!task.modelId
  const planned=google?'agy:'+task.modelId:task.modelId||({instinct:'instinct','claude-standard':'sonnet','claude-opus':'opus'} as Record<string,string>)[task.route??'']||''
  const preferred=recipient===task.owner?planned:''
  const compatible=task.route==='instinct'?planned==='instinct':
    task.route?.startsWith('claude-')?['haiku','sonnet','opus'].includes(planned):google
  const roomDefault=useContext(RoomDefault)
  const selection=provider||(compatible?preferred:!task.route&&!task.modelId?roomDefault:'')
  const source=external&&room?.providers.includes(selection)?selection:''
  const kickoff=task.owner==='business-analyst'
    ?t('ابدأ تحليل المتطلبات. اسألني بحد أقصى ٧ أسئلة ضرورية لم يحسمها الوصف، وحدد المخاطر والافتراضات. لو المعلومات كافية اكتب مسودة SRS بالإنجليزي مع معايير قبول قابلة للقياس. تواصل معايا بالمصري ولا تفترض موافقتي.',
       'Start requirements analysis. Ask up to seven essential questions not answered in the brief. Identify assumptions and risks. If sufficient, draft the SRS with measurable acceptance criteria. Do not assume approval.')
    :t('ابدأ في التكليف حسب تخصصك. قدّم مسودة فعلية للمخرج المطلوب وخطوات التحقق. وضّح أي معلومات ناقصة وإيه اللي محتاج موافقة. لا تدّعي تنفيذ أو نشر أي حاجة.',
       'Begin the assignment as the designated specialist. Produce a first deliverable and verification steps. Identify blockers and required approvals. Do not claim execution or deployment.')
  const [assignment,setAssignment]=useState<string>()
  const message=starting?(assignment??kickoff):text
  const suggested=starting&&room?.start.reason==='ready'&&room.remaining>0?room.suggestion:null
  const reason=suggested&&({
    routine:t('مهمة روتينية','Routine task'),
    planning:t('تخطيط وتحليل','Planning and analysis'),
    implementation:t('تنفيذ عام','General implementation'),
    sensitive:t('مهمة حساسة','Sensitive task'),
    critical:t('قرار حرج','Critical decision')
  })[suggested.tier]
  const optional=kind==='handoff'||kind==='invite'
  const blocked=(starting&&room?.start.reason!=='ready')||(!optional&&!message.trim())||(kind!=='note'&&!recipient)||
    (external&&(!source||!room?.remaining||reference.length>2000))
  const body:Message={revision:room?.revision??'',kind,target:recipient,text:message,
    provider:source,consent:false,reference:external?reference:''}
  const key=JSON.stringify(body)
  const prompt=preview?.key===key?preview.prompt:''

  const notice=prompt&&preview?.omitted?preview:undefined
  async function act(action:'refresh'|'preview'|'send'){
    if(busy)return
    wait(true)
    fail('')
    reset()
    try{
      if(action==='refresh'){
        await refresh()
        // The new snapshot triggers the cancellable room read below.
      }
      else if(action==='preview'){
        const result=await service.preview(task.id,body)
        show({...result,key})
      }else{
        if(blocked||(external&&(!prompt||!consent)))return
        if(external)sending(recipient)
        const result=await service.send(task.id,{...body,consent:external&&consent})
        setRoom(result)
        if(recipient)turn(Math.floor(result.participants.indexOf(recipient)/3))
        animate({id:recipient,from:room?.lead??"",kind,revision:result.revision})
        if(starting){
          choose('ask');pick(task.owner);route('');setAssignment(undefined)
          await refresh().catch(()=>fail('refresh'))
        }else write('')
        if(optional){choose('ask');pick(recipient);route('')}
      }
    }catch(e){
      if(action==='send')await service.info(task.id).then(setRoom,()=>{})
      fail(e instanceof Error?e.message||'failed':'failed')
    }
    finally{wait(false);sending('')}
  }
  return <section className="meeting" data-testid="room" aria-busy={busy}>
    <div className="meeting-bar">
      <h3>{t('غرفة المهمة','Task room')} · <bdi>{task.id}</bdi></h3>
      <button type="button" data-testid="room-refresh" disabled={busy} onClick={()=>act('refresh')}>{t('تحديث','Refresh')}</button>
    </div>
    {room&&<>
      <div className="task-launch" data-testid="task-launch">
        <div aria-live="polite">
          <strong><bdi>{name(task.owner)}</bdi> · <bdi>{planned||task.route||t('اختيار يدوي','Manual selection')}</bdi></strong>
          {room.started?<span data-testid="start-evidence">{t('وصل رد بدء المهمة','Kickoff reply received')} · <bdi>{room.started.provider}</bdi> · {new Date(room.started.at).toLocaleString()}
            {room.start.status==='waiting'&&t(' · في انتظار المراجعة',' · Awaiting review')}
            {room.start.status==='todo'&&t(' · الرد محفوظ والحالة لسه للتنفيذ. راجع اللوحة.',' · Reply saved, board still to do. Check status.')}</span>:
            <span>{({
              ready:!room.providers.length?t('جاهزة، بس مفيش AI متصل يرد عليها. تقدر تلصق رد بنفسك تحت.','Ready, but no AI is connected to answer. You can paste a reply below.'):room.start.status==='doing'?t('قيد التنفيذ على اللوحة. لسه مفيش رد بدء مسجّل.','In progress on the board. No kickoff reply yet.'):t('جاهزة. الحالة هتتغير بعد وصول الرد.','Ready. Status changes after a reply.'),
              paused:task.status==='waiting'?t('في انتظار المراجعة أو الاعتماد.','Awaiting review or acceptance.'):t('المهمة مكتملة أو متوقفة.','Completed or paused.'),
              dependencies:t('مستنية انتهاء','Waiting for')+' '+room.start.blocked.join(', '),
              inactive:t('الموظف غير نشط.','Employee inactive.'),
              capacity:t('حد المهام المتزامنة مكتمل. خلّص أو وقّف مهمة شغالة.','Capacity reached. Finish or pause another task.'),
              answered:''
            })[room.start.reason]}</span>}
          {starting&&<small>{t('راجع نص التكليف بالأسفل. بعد حفظ الرد هتنتقل المهمة لانتظار المراجعة. طلب واحد من غير نشر.','Review the assignment below. One request. A saved reply moves the task to Waiting for review. No deployment.')}</small>}
        </div>
        {room.start.reason==='ready'&&!room.providers.length&&connect&&<button type="button" className="primary" data-testid="connect-provider" onClick={connect}>{t('وصّل AI الأول','Connect an AI first')}</button>}
        {room.start.reason==='ready'&&(room.providers.length>0||!connect)&&<button type="button" className="primary" data-testid="task-start" disabled={busy} onClick={()=>{
          reset();fail('');choose('start');pick(task.owner);route('')
          requestAnimationFrame(()=>log.current?.nextElementSibling?.scrollIntoView({block:'center'}))
        }}>{t('بدء المهمة','Start task')}</button>}
      </div>
      <div className="meeting-log" data-testid="room-log" ref={log} role="log" tabIndex={0} aria-label={t('سجل الغرفة','Room history')}>
        {room.events.map((event,i)=><div key={event.at+'-'+i} data-owner={event.actor==='Owner'}>
          <div className="meeting-bar">
            <bdi>{name(event.actor)}</bdi>
            <small>{events[event.kind]??event.kind}</small>
            {!!event.at&&<small>{new Date(event.at).toLocaleString(t('ar-EG','en'),{dateStyle:'short',timeStyle:'short'})}</small>}
          </div>
          <div dir="auto">{event.kind==='reply'?<Reply text={event.text}/>:event.text}</div>
        </div>)}
      </div>
      <fieldset disabled={busy} onChange={e=>{if(e.target instanceof HTMLInputElement&&e.target.type==='checkbox')return;reset()}}>
        <div className="meeting-fields">
          <label>{t('الإجراء','Action')}
            <select data-testid="room-kind" value={kind} onChange={e=>{choose(e.target.value as Kind);pick('');route('')}}>
              {starting&&<option value="start">{events.start}</option>}
              {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {kind!=='note'&&<label>{t('الموظف','Employee')}
            <select data-testid="room-target" disabled={starting||!choices.length} value={recipient} onChange={e=>{route('');pick(e.target.value);const i=people.indexOf(e.target.value);if(i>=0)turn(Math.floor(i/3))}}>
              {choices.map(id=><option key={id} value={id}>{name(id)}</option>)}
              {!choices.length&&<option value="">{t('مفيش موظف متاح','No eligible employee')}</option>}
            </select>
          </label>}
          {external&&<label>{t('المزوّد','Provider')}
            <select data-testid="room-provider" disabled={!room.providers.length} value={source} onChange={e=>route(e.target.value)}>
              {!source&&<option disabled value="">{room.providers.length?t('اختار الموديل','Choose model'):t('غير متصل','Unavailable')}</option>}
              {room.providers.map(id=><option key={id}>{id}</option>)}
            </select>
          </label>}
        </div>
        {suggested&&room.providers.includes(suggested.provider)&&<div data-testid="room-suggestion">
          <p>{t('اقتراح المنسّق','Orchestrator suggestion')} · <bdi>{suggested.provider}</bdi> · {reason}</p>
          <RouteReason policy={suggested.policy} t={t}/>
          {source===suggested.provider?<small>{t('الموديل ده متحدد حاليًا','Already selected')} · </small>:
            <button type="button" data-testid="use-suggestion" onClick={()=>{reset();route(suggested.provider)}}>
              {t('اختار للطلب ده فقط','Use for this request')}
            </button>}
          <small>{t('الاقتراح مبني على المهمة. راجع الحصة قبل الإرسال.','Based on the assigned task. Check quota before sending.')}</small>
        </div>}
        {external&&!source&&room.providers.length>0&&<p role="status" data-testid="model-required">{preferred||task.route?t('اختار موديل متاح بنفسك. مفيش تحويل تلقائي.','Choose an available model. No automatic fallback.'):t('اختار الموديل للطلب ده.','Choose a model for this request.')}</p>}
        {external&&source&&preferred&&source!==preferred&&<p>{t('بديل للطلب ده فقط','Override for this request only')} · {source}</p>}
        {external&&(source||!room.providers.length)&&<p>{!source?t('مفيش مزوّد متاح. الصق رد يدوي أو احفظ ملاحظة محلية.','No provider available. Paste a reply or save a local note.'):
          !room.remaining?t('خلص عدد الطلبات. تقدر تلصق رد يدوي.','No requests left. You can paste a reply.'):
          t('طلبات متبقية لكل الغرف','Requests left across rooms')+' · '+room.remaining}</p>}
        {external&&source.startsWith('agy:')&&<p>{t('راجع حصة Antigravity واقفل الاستخدام المدفوع.','Check Antigravity quota and disable extra usage.')}</p>}
        {external&&source==='instinct'&&<p className="alert">{t('بوت Telegram مشترك. متبعتش كود خاص أو بيانات حساسة.','Shared Telegram bot. Never send private code or sensitive data.')}</p>}
        {external&&['sonnet','opus','haiku'].includes(source)&&<LoginCheck t={t} check={service.checkLogin} disabled={busy} failed={error==='502'}/>}
        {external&&reference.length>2000&&<p role="alert">{t('اختصر المرجع لـ ٢٠٠٠ حرف.','Shorten the reference to 2,000 characters.')}</p>}
        {external&&room.start.handoff&&task.after.length>0&&<div data-testid="room-prerequisites" style={{overflowWrap:'anywhere'}}>
          <strong>{t('نتائج المهام السابقة ضمن الطلب','Prerequisite results in this request')}</strong>
          {room.start.handoff.outcomes.map(item=><p key={item.id} dir="auto"><bdi>{item.id}</bdi> · <span dir="auto">{item.result}</span></p>)}
          {room.start.handoff.omitted.length>0&&<p role="status">{t('نتائج غير متاحة أو مستبعدة من الطلب','Unavailable or excluded results')} · {room.start.handoff.omitted.join(', ')}</p>}
        </div>}
        {external&&!starting&&!text&&<button type="button" data-testid="room-starter" onClick={()=>write(kind==='review'?
          t('راجع آخر تسليم وحدد المخاطر والاختبارات المطلوبة.','Review the last handoff and list risks and required tests.'):
          t('راجع التكليف واقترح خطوات التنفيذ والتحقق، وحدد أي معلومات ناقصة.','Review the assignment. Suggest implementation and verification steps and flag missing details.'))}>
          {kind==='review'?t('جهّز طلب مراجعة','Draft a review request'):t('ابدأ من التكليف','Draft from assignment')}</button>}
        <label>{kind==='manual'?t('الصق الرد هنا','Paste the reply here'):optional?t('رسالة اختيارية','Optional message'):t('رسالة','Message')}
          <textarea onFocus={pin} data-testid="room-text" dir="auto" maxLength={1500} rows={3} value={message} onChange={e=>{reset();if(starting)setAssignment(e.target.value);else write(e.target.value)}}/>
        </label>
        {external&&!prompt?<button type="button" className="primary" data-testid="room-preview" disabled={!!blocked}
          onClick={()=>act('preview')}>{t('عاين قبل الإرسال','Preview before sending')}</button>:<>
          {external&&<>
            <small>{t('حجم النص المرسل بالحروف','Characters to send')} · <bdi dir="ltr">{prompt.length} / 8000</bdi></small>
            {notice&&<div role="status" data-testid="history-notice">
              <small>{t('عدد الرسائل الأقدم خارج المعاينة','Older events excluded from preview')} · {notice.omitted}</small>
              {notice.latestReplyMissing&&<p className="alert">{t('آخر رد مش موجود في المعاينة. اختصر المرجع أو انسخ الجزء المطلوب في سؤالك قبل المراجعة.','Latest reply excluded. Shorten the reference or paste the relevant passage into your question before review.')}</p>}
            </div>}
            {preview?.execution&&<ExecutionNotice id={preview.execution.id} t={t}/>}
            <div className="meeting-prompt" data-testid="room-prompt" dir="auto" tabIndex={0}>{prompt}</div>
            <label className="meeting-check"><input type="checkbox" data-testid="room-consent" checked={consent}
              onChange={e=>approve(e.target.checked)}/>{t('موافق أبعث النص ده مرة واحدة إلى','Send this exact text once to')+' '+source}</label>
          </>}
          <button type="button" className="primary" data-testid="room-send" disabled={!!blocked||(external&&!consent)}
            onClick={()=>act('send')}>{starting?t('تشغيل مرة واحدة','Run once'):external?t('إرسال','Send'):optional?labels[kind]:t('حفظ محلي','Save locally')}</button>
        </>}
      </fieldset>
      <div className="meeting-floor">
        <div className="meeting-caption"><strong data-testid="room-lead">{t('قائد الغرفة','Room lead')} · <bdi>{name(room.lead)}</bdi></strong>
          {people.length>3?<div className="meeting-bar">
            <button disabled={!page||busy} onClick={()=>turn(page-1)}>{t('السابق','Previous')}</button>
            <bdi dir="ltr">{page+1} / {Math.ceil(people.length/3)}</bdi>
            <button disabled={busy||page*3+3>=people.length} onClick={()=>turn(page+1)}>{t('التالي','Next')}</button>
          </div>:<span>{t('الحضور','Attendees')} · {people.length}</span>}
        </div>
        <div className="conference-window">
        <div className="meeting-table studio-space">
          <Conference/>
          <svg className="meeting-sheet" ref={sheet} aria-hidden="true" viewBox="0 0 28 32"><path fill="#fff6d9" d="M3 1h15l7 7v23H3z"/><path fill="#f5be5a" d="M18 1v7h7z"/><path d="M7 13h14M7 18h14M7 23h8" stroke="#17665e" strokeWidth="2"/></svg>
          {seats.map((id,i)=><button data-position={2*i-seats.length+1} type="button" key={id} className="meeting-seat" data-seat={id} disabled={busy}
            aria-label={labels[kind==='review'?'review':'ask']+' · '+name(id)}
            onClick={()=>{reset();route('');choose(kind==='review'?'review':'ask');pick(id)}} data-lead={room.lead===id} data-active={pending===id} aria-pressed={external&&recipient===id} title={name(id)}>
            <div className="meeting-face" data-motion={motion.id===id?motion.kind:''} key={motion.id===id?motion.revision:id}>
              <Attendee id={id} index={data.employees.findIndex(e=>e.id===id)}/>
            </div>
            <bdi>{pending===id?t("بيكتب…","Writing…"):name(id)}</bdi>
          </button>)}
        </div></div>
      </div>
    </>}
    {busy&&<p role="status">{t('جاري تنفيذ الطلب…','Working…')}</p>}
    {error&&<p role="alert" className="alert">{['412','409'].includes(error)?
      t('الغرفة اتغيّرت. حدّث وراجع الرسائل.','Room changed. Refresh and review the conversation.'):
      error==='429'?t('انتهت محاولات الغرف للجلسة دي.','Room allowance exhausted.'):
      error==='502'?t('تعذر الحصول على رد. راجع تسجيل دخول المزوّد وحدود الاشتراك.','No response. Check the provider login and quota.'):
      error==='400'?t('راجع الرسالة وحالة الموظف.','Check the message and employee availability.'):
      t('تعذّر تأكيد الطلب. حدّث الغرفة قبل المحاولة تاني.','Could not confirm the request. Refresh the room before retrying.')}</p>}
  </section>
}
