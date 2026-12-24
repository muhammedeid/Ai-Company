import {BenchmarkHistory,type Observation} from './BenchmarkHistory'
import {MakerRecords,type MakerRecord} from './MakerRecords'
import {createContext,useEffect,useState} from 'react'
import type {Translate} from './dashboard/Projects'
import {Icon} from './dashboard/icons'
import './providers.css'

export type Provider={pausedReason?:string;circuit?:{state:'closed'|'ready'|'paused'|'probing';retryMs:number};activity?:{attempts:number;active:number;failures:number;meanMs:number|null};id:'instinct'|'claude'|'antigravity'|'local';enabled:boolean;models:string[];status:string}
export type ProviderService=(check:boolean|'antigravity')=>Promise<{providers:Provider[];history?:Observation[];records?:Record<string,MakerRecord>}>
export const RoomDefault=createContext('')
const names={local:'Local models',instinct:'Instinct',claude:'Claude',antigravity:'Antigravity'}
const flags={local:'',instinct:'--instinct',claude:'--claude',antigravity:'--agy="MODEL"'}

function statusText(status:string,t:Translate){
 const labels:Record<string,string>={
  unchecked:t('لم يُفحص بعد','Not checked'),
  disabled:t('غير مفعّل','Disabled'),
  'signed-in':t('تم تسجيل الدخول','Signed in'),
  selectable:t('متاح للاختيار','Selectable'),
  'signed-out':t('سجّل الدخول على جهاز التشغيل','Sign in on the host'),
  missing:t('أداة التشغيل غير موجودة','CLI missing on host'),
  'other-auth':t('راجع نوع الحساب','Check account type'),
  'unknown-model':t('راجع اسم الموديل','Check model name'),
  'login-or-cli-check-failed':t('تعذّر فحص تسجيل الدخول. راجع agy login --status على جهاز التشغيل.','Login check failed. Run agy login --status on the host.'),
  'local-offline':t('برنامج الموديلات مش شغال على جهاز المكتب. افتحه وافحص تاني.','The model program is not running on the Office host. Open it, then check again.'),
  'local-missing':t('موديل من اللي ضفتهم مبقاش موجود. راجعه تحت.','A model you added is no longer there. Check the list below.'),
  timeout:t('انتهت مهلة الفحص','Check timed out')
 }
 return labels[status]??t('تعذر الاتصال. راجع الإعدادات على جهاز التشغيل.','Check failed. Review the host configuration.')
}

export function Providers({service,t,value,select}:{service:ProviderService;t:Translate;value:string;select:(v:string)=>void}){
 const [history,setHistory]=useState<Observation[]>([])
 const [rows,set]=useState<Provider[]>([])
 const [work,keep]=useState<Record<string,MakerRecord>>()
 const [phase,change]=useState<'load'|'check'|'ready'|'error'>('load')
 const [time,stamp]=useState(0)
 const busy=phase==='load'||phase==='check'
 useEffect(()=>{
   let active=true
   service(false).then(result=>{if(active){setHistory(result.history??[]);keep(result.records);set(result.providers);change('ready')}},()=>{if(active)change('error')})
   return ()=>{active=false}
 },[service])
 async function check(mode:true|'antigravity'=true){
   change('check')
   try{
     const result=await service(mode)
     setHistory(result.history??[])
     set(previous=>result.providers.map(row=>mode==='antigravity'&&row.id!=='antigravity'
       ?previous.find(p=>p.id===row.id)??row:row))
     if(mode===true)stamp(Date.now())
     change('ready')
   }catch{change('error')}
 }
 const models=rows.filter(row=>row.enabled).flatMap(row=>row.models)
 return <section className="provider-panel" data-testid="provider-settings" aria-labelledby="provider-title">
   <div className="provider-intro">
    <div><h2 id="provider-title">{t('مزوّدو الذكاء الاصطناعي','AI Providers')}</h2>
    <p>{t('الفحص على جهاز تشغيل المكتب. لا تُرسل مهام أو ملفات.','Checks run on the Office host. No tasks or files are sent.')}</p></div>
    <button type="button" className="primary" data-testid="provider-check" disabled={busy} onClick={()=>check()}>
     <Icon name="refresh"/>{phase==='check'?t('جارٍ الفحص…','Checking…'):t('فحص الاتصال','Check connections')}
    </button>
   </div>
   <div role="status">{phase==='load'?t('جارٍ تحميل الإعدادات…','Loading settings…'):
    phase==='ready'&&time>0?t('آخر فحص ','Last checked ')+new Date(time).toLocaleTimeString(t('ar-EG','en-GB')):''}</div>
   {phase==='error'&&<p role="alert">{t('تعذر تحديث الحالة. أعد الفحص.','Could not refresh status. Check again.')}</p>}
   {phase==='ready'&&!rows.length&&<p>{t('لا يوجد مزوّدون.','No providers configured.')}</p>}
   <div className="provider-list">{rows.map(row=><div key={row.id} className="provider-item">
     <div className="provider-heading"><strong dir="ltr">{names[row.id]}</strong>
     <span data-enabled={row.enabled}>{row.pausedReason?t('متوقف مؤقتًا','Paused'):row.enabled?t('مفعّل','Enabled'):t('متوقف','Off')}</span></div>
     <p>{phase==='error'?t('الحالة غير متاحة','Status unavailable'):statusText(row.pausedReason??row.status,t)}</p>
     {row.id==='antigravity'&&row.pausedReason&&<button type="button" disabled={busy} onClick={()=>check('antigravity')}>
       {t('إعادة الاتصال بـ Antigravity','Reconnect Antigravity')}
     </button>}
     {phase==='ready'&&row.circuit&&row.circuit.state!=='closed'&&<p role="status">
       {row.circuit.state==='paused'?t('وقت الفحص، المزوّد متوقف مؤقتًا. الثواني المتبقية','Paused at last check. Seconds remaining')+' '+Math.ceil(row.circuit.retryMs/1000):
        row.circuit.state==='probing'?t('طلب الاستعادة قيد التنفيذ','Recovery request in progress'):
        t('جاهز لطلب واحد بموافقتك','Ready for one approved request')}
     </p>}
     {row.activity&&phase==='ready'&&<details data-testid={'activity-'+row.id}>
       <summary>{t('نشاط المزوّد','Adapter activity')} · {row.activity.attempts}</summary>
       <p>{t('طلبات المحادثات والغرف والدفعات منذ تشغيل المكتب، عند آخر تحديث. لا تقيس الرصيد أو جودة الرد.','Chat, room and batch attempts since Office started, as of last refresh. Quota and answer quality are unknown.')}</p>
       <p>{t('قيد التنفيذ','Active')} {row.activity.active} · {t('أخطاء الاتصال أو التنفيذ','Adapter errors')} {row.activity.failures}</p>
       <p>{t('متوسط مدة المحاولات المكتملة','Mean completed attempt time')} <bdi>{row.activity.meanMs===null?'—':row.activity.meanMs+' ms'}</bdi></p>
     </details>}
     <div className="provider-models">{row.models.map(m=><bdi key={m}>{m}</bdi>)}</div>
     {row.id==='instinct'&&<small>{t('بوت Telegram مشترك. استخدم بيانات غير سرية فقط.','Shared Telegram bot. Use non-confidential data only.')}</small>}
     {row.id!=='local'&&<details open={!rows.some(r=>r.enabled)}><summary>{t('إعداد الاتصال','Connection setup')}</summary>
      <p>{t('على جهاز التشغيل، أضف الخيار ده لأمر بدء المكتب ثم أعد التشغيل.','On the host, add this option to the Office launch command and restart.')}</p>
      <code dir="ltr">{flags[row.id]}</code>
      {row.id==='antigravity'&&<p>{t('استبدل MODEL باسم من agy models بعد تسجيل الدخول.','Replace MODEL with a name from agy models after signing in.')}</p>}
      {row.id==='instinct'&&<p>{t('شغّل خدمة Instinct على نفس الجهاز على منفذ 8000.','Start the local wrapper on port 8000 on the same host.')}</p>}
      {row.id==='claude'&&<p>{t('سجّل الدخول إلى Claude Code بحساب تشغيل المكتب.','Sign in to Claude Code as the Office host user.')}</p>}
     </details>}
   </div>)}</div>
   <div className="provider-choice">
    <label htmlFor="room-default">{t('موديل الغرف الافتراضي','Default room model')}
     <small>{t('للجلسة الحالية فقط، لو المهمة من غير موديل محدد. الإرسال يحتاج موافقتك.','For this session, only on tasks without a planned model. Sending still requires consent.')}</small>
    </label>
    <select id="room-default" data-testid="room-default" disabled={busy||phase==='error'||(!models.length&&!value)} value={value} onChange={e=>select(e.target.value)}>
     <option value="">{t('اختيار عند كل طلب','Choose per request')}</option>
     {value&&!models.includes(value)&&<option disabled value={value}>{value} · {t('غير متاح','Unavailable')}</option>}
     {models.map(m=><option value={m} key={m}>{m}</option>)}
    </select>
   </div>
   {value==='instinct'&&<p role="status">{t('لا ترسل معلومات خاصة للبوت المشترك.','Keep private information out of the shared bot.')}</p>}
   {work&&<MakerRecords rows={work} t={t}/>}
   <BenchmarkHistory rows={history} t={t}/>
   <small>{t('أمر التشغيل على السيرفر أو اللابتوب','Host launch command')} <code dir="ltr">npm run start:all</code></small>
 </section>
}
