// Office Antigravity integration v1
import {RouteReason,type Policy} from '../RouteReason'
import {ExecutionNotice,type Execution} from '../ExecutionNotice'
import {Tree,DocumentView} from './Documents'
import {useEffect,useRef,useState} from 'react'
import type {Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import {Mandate,type MandateState} from './Mandate'
import {Pictures,type Picture} from './Pictures'
import './worker.css'
import {executionPlan} from './execution-plan.mjs'
import {presets,presetOf} from './presets.mjs'
import {finding} from './findings.mjs'

type Config={extend?:{goal:string;paths:string[]};externalReview?:boolean;callLimit?:number;requireEvidence?:boolean;recover?:string;balance?:boolean;ciBenchmark?:boolean;antigravity?:boolean;focus?:string;rework?:boolean;shared:boolean;opus:boolean;claudeLimit:number;model:string;limit:number;reuse:boolean;drafts:boolean}
type Row={live?:boolean;last?:boolean;over?:boolean;step?:{round:number;act:string};extend?:{goal:string;paths:string[]};retry?:{previous:string;attempt:number;cap:number;reason:string};workload?:{doing:number;queued:number};policy?:Policy;benchmark?:{correct:number;total:number;ms:number;previous:string};recheck?:boolean;review?:boolean;fix?:boolean;tier?:string;id:string;owner:string;provider:string;title:string}
type Delivery={pictures?:Omit<Picture,'data'>[];optional?:string[];extraReview?:boolean;extensionAttempts?:number;stale?:boolean;ciLink?:string;ciRevision?:string;ciCheck?:boolean;ciRepair?:boolean;ci?:string;ciCode?:string;ciAttempts?:number;policy?:Policy;sql?:{status:string;link?:string};required:string[];votes:{role:string;provider?:string;verdict:string;finding:string}[];changes:boolean;revisions?:number;tier?:string;id:string;folder:string;files:string[];summary:string;summaryDetail?:string;provider:string;owner:string}
type State={mandate?:MandateState;retryLimit?:number;recovery?:{id:string;owner:string;provider:string;attempts:number;reason:string}[];actor?:string;issues?:{id:string;role?:string;reason:string}[];state:string;run?:string;current?:string;error?:string;calls:number;occupied:boolean;items:Delivery[];queue:Row[]}
type Plan={limits?:{all:number;claude:number};ticket:string;queue:(Row & {execution:Execution;after:string[];payload:string})[];blocked:{id:string;reason:string;provider:string;tier:string;alternative?:{provider:string;antigravity:boolean}}[]}
export type WorkerService={
  status:(id:string)=>Promise<State>
  preview:(id:string,config:Partial<Config>)=>Promise<Plan>
  action:(id:string,action:'start'|'stop'|'accept'|'ci-check'|'extra-review'|'mandate',body:object)=>Promise<State>
  file:(id:string,task:string,index:number)=>Promise<string>
  page:(id:string,task:string,folder:string,index:number)=>Promise<string>
  pictures:(id:string,task:string,folder:string)=>Promise<Picture[]>
  example:(id:string,task:string,folder:string,name:string,note:string)=>Promise<void>
}
type Props={onActivity:(value:{project:string;task:string;actor:string;count:number;key:string})=>void;library:boolean;id:string;data:Snapshot;t:Translate;service:WorkerService;refresh:()=>Promise<void>;open?:boolean;delivery?:string;onState?:(project:string,state:string)=>void}

export function Worker({open=false,delivery='',onState,onActivity,library,id,data,t,service,refresh}:Props){
  const [config,set]=useState<Config>(presets.balanced)
  const [state,update]=useState<State>()
  const [plan,preview]=useState<Plan>()
  const visit=useRef(0)
  useEffect(()=>()=>{visit.current++},[id])
  const [handoff,notice]=useState<'ready'|'empty'|'failed'|'refresh'|''>('')
  const [confirm,agree]=useState(false)
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [file,show]=useState<{name:string;text:string}>()
  const [expanded,toggle]=useState(open)
  const panel=useRef<HTMLElement>(null)
  const [checking,checkTask]=useState('')
  const latest=useRef(refresh)
  const wanted=!!state?.items.some(entry=>entry.id===delivery)
  // The owner asked for one delivery, so take them to it once it has loaded.
  useEffect(()=>{
    if(wanted&&open)panel.current?.querySelector('[data-testid="delivery-'+CSS.escape(delivery)+'"]')?.scrollIntoView({block:'start'})
  },[wanted])
  latest.current=refresh
  const active=state?.state==='running'||state?.state==='stopping'
  const previous=useRef('')
  // Status polls and the start result both land here, so a new batch is noticed at once.
  useEffect(()=>{if(state)onState?.(id,state.state)},[state])
  useEffect(()=>{
    let alive=true
    let timer:number
    async function poll(){
      try{
        const next=await service.status(id)
        if(!alive)return
        update(next)
        const working=next.mandate?.state==='active'&&next.mandate.phase!=='owner'||!!next.mandate?.answers?.length
        const key=[next.mandate?.log?.at(-1)?.at,next.mandate?.state,next.items.length,next.state,next.current,next.actor,next.calls,next.run].join('/')
        if(previous.current!==key){
          onActivity({project:id,task:next.occupied?next.current??'':'',actor:next.occupied?next.actor??'':'',count:next.items.reduce((n,e)=>n+e.files.length,0),key})
          if(previous.current||next.current||next.items.some(e=>['todo','doing'].includes(data.tasks.find(task=>task.id===e.id)?.status??'')))await latest.current()
          previous.current=key
        }
        if(alive&&(next.occupied||working))timer=window.setTimeout(poll,1100)
      }catch{if(alive)fail('load')}
    }
    if(!busy)void poll()
    return ()=>{alive=false;clearTimeout(timer)}
  },[id,service,busy])
  function edit(next:Partial<Config>){notice('');set({...config,...next});preview(undefined);agree(false)}
  async function run(fn:()=>Promise<void>){
    if(busy)return false
    wait(true);fail('');notice('')
    try{await fn();return true}catch(e){fail(e instanceof Error?e.message:'error');edit({});return false}
    finally{wait(false)}
  }
  // The mandate explains a refusal beside the pressed button, so this returns the reason instead of showing it here.
  async function decide(body:object){
    if(busy)return 'locked'
    wait(true);fail('');edit({})
    let refused=''
    try{update(await service.action(id,'mandate',body))}catch(e){refused=e instanceof Error?e.message:'error'}
    // The decision is settled here. A board that cannot be read right now changes nothing about it.
    try{await latest.current()}catch{/* The next look reads it again. */}
    wait(false)
    return refused
  }
  const status:Record<string,string>={
    partial:t('انتهت الدفعة وفي مهام محتاجة متابعة','Batch finished with issues'),idle:t('جاهز','Idle'),running:t('شغّال','Running'),stopping:t('جاري الإيقاف','Stopping'),stopped:t('متوقف','Stopped'),
    interrupted:t('التشغيل اتقطع. راجع الباقي قبل الاستكمال.','Interrupted. Preview remaining tasks to resume.'),
    complete:t('الدفعة خلصت','Batch complete'),failed:t('الدفعة توقفت','Batch halted')
  }
  const tiers:Record<string,string>={
    reuse:t('رد محفوظ، من غير طلب جديد','Saved reply, no call'),
    critical:t('قرار معماري أو أمني حساس','Architecture or high-risk decision'),
    sensitive:t('تغيير تشغيلي أو تكامل محتاج مراجعة','Operational change or integration'),
    planning:t('تحليل أو تصميم','Analysis or design'),
    implementation:t('تنفيذ عام','General implementation'),
    routine:t('مهمة محددة زي التوثيق أو الاختبارات','Routine documentation or testing'),
    fixed:t('حسب الخطة أو اختيارك','Planned or selected model')
  }
  const [focus,selectFocus]=useState('')
  const [goal,setGoal]=useState('')
  const [paths,setPaths]=useState('')
  const additions=paths.split(',').map(s=>s.trim()).filter(Boolean)
  const draft=state?.items.find(e=>e.id===focus&&!e.stale&&!e.ci&&!e.votes.length&&['backend-developer','frontend-developer'].includes(e.owner))
  useEffect(()=>{notice('');setGoal('');setPaths('');preview(undefined);agree(false)},[focus,id])
  const [rework,repair]=useState(false)
  const name=(role:string)=>data.employees.find(e=>e.id===role)?.role??role
  const sqlLabels:Record<string,string>={
    missing:t('محتاجين نتيجة اختبار SQL للنسخة دي','SQL evidence needed for this revision'),
    running:t('في انتظار نتيجة GitHub Actions','Waiting for GitHub Actions'),
    failed:t('اختبار قاعدة البيانات فشل','Database check failed'),
    smoke:t('الاختبار المبدئي نجح. لسه محتاجين نسخة 001 الفعلية.','Smoke passed. The real 001 baseline is still required.'),
    passed:t('نجح الاختبار على نسخة 001 المقدمة','Passed with the supplied 001 baseline')
  }
  const why:Record<string,string>={
    program:t('Claude Code على الجهاز ما نجحش في اختبار العزل','Claude Code on this computer did not pass the folder check'),
    files:t('ملفات الورشة ما ينفعش تتسلم','The workshop files cannot be delivered'),
    extensionLimit:t('وصلت لحد محاولات الاستكمال','Extension attempt limit reached'),
    'ci-limit':t('وصلنا لحد محاولات إصلاح CI','CI repair limit reached'),
    'ci-rework':t('فعّل التصحيح وعاين المهمة','Enable revision and preview the task'),
    'ci-repository':t('راجع مستودع المشروع','Check project repository'),
    cooldown:t('المزوّد متوقف مؤقتًا. راجع الإعدادات وأعد المعاينة بعد دقيقة.','Provider paused. Check Settings and preview again in a minute.'),
    callLimit:t('وصلت لحد كل الطلبات في الدفعة','Batch call limit reached'),
    evidence:t('الموديل ملوش عينة CI مطابقة ناجحة بالكامل','No fully passing CI sample for this model'),
    retryLimit:t('وصلت لحد إعادة المحاولة في Smart. راجع المهمة يدويًا.','Smart retry limit reached. Review manually.'),
    uncertain:t('نتيجة الطلب غير مؤكدة. Smart أوقف إعادة الإرسال. راجع سجل المزوّد أولًا.','Outcome unknown. Smart blocked replay. Check provider activity first.'),
    retryPreview:t('راجع آخر محاولة قبل إعادة الإرسال.','Review the last attempt before resending.'),
    rework:t('مطلوب تعديل. فعّل التصحيح أو راجع حد المحاولات','Changes required. Enable revision or check the retry limit'),
    unchanged:t('الموظف رجّع نفس الملفات. النسخة القديمة محفوظة','No file changes. Previous delivery retained.'),
    capacity:t('وصلنا لحد المهام اللي شغالة مع بعض','Concurrent task limit reached'),
    'review-format':t('رد المراجع مفيهوش قرار بالصيغة المطلوبة. المراجعة لسه معلّقة.','No valid decision. Review remains pending.'),
    'review-ambiguous':t('الرد فيه قرارات متعارضة أو حقول زيادة. مفيش اعتماد.','Conflicting decisions or extra fields. No vote saved.'),
    'review-missing':t('المراجع ما كتبش سبب القرار.','Missing review rationale.'),
    'review-length':t('تعليق المراجع تجاوز ٢٠٠٠ حرف.','Review exceeds 2,000 characters.'),
    format:t('صيغة الرد غير صالحة','Invalid response format'),
    'file-count':t('الرد لازم يحتوي من ملف لستة','Expected one to six files'),
    summary:t('التشغيل السابق رفض الملخص. النسخة المحفوظة لم تتغيّر.','Previous run rejected the summary. Saved files are unchanged.'),
    content:t('محتوى ملف ناقص أو أكبر من الحد','Empty or oversized file'),
    unchecked:t('التقرير رجع من غير اختبارات القبول المسجلة','The report came back without its recorded acceptance tests'),
    readonly:t('الموظف مسموح له بتقرير نصي بس','Role restricted to text reports'),
    duplicate:t('أسماء الملفات متعارضة','Conflicting filenames'),
    privateContext:t('السياق حساس. تم إيقاف الإرسال للبوت المشترك.','Sensitive context. Shared bot blocked.'),
    budget:t('وصلت لحد طلبات Claude للدفعة','Claude batch limit reached'),
    dependencies:t('مستنية الاعتماديات','Needs prerequisites'),provider:t('الموديل مش متاح أو فشل الطلب. راجع الدخول والحدود.','Provider unavailable or failed. Check login and limits.'),
    inactive:t('موظف غير نشط','Employee inactive'),waiting:t('متوقفة','On hold'),
    'invalid-output':t('صيغة الملفات غير صالحة','Invalid file response'),unsafe:t('محتوى محتمل يكون حساس','Potentially sensitive content'),
    path:t('مسار غير مسموح','Unsafe path'),modified:t('الملف اتغيّر على الجهاز','File changed on disk'),
    storage:t('راجع مساحة القرص وصلاحيات المجلد','Check disk and folder permissions'),
    changed:t('المهمة أو الغرفة اتغيّرت','Room or task changed'),limit:t('السياق أكبر من الحد','Context too large')
  }
  const modes={
    economy:[t('اقتصادي','Economy'),t('مهمة واحدة وطلب واحد بحد أقصى','One task, at most one request')],
    balanced:[t('متوازن','Balanced'),t('لحد ٣ مهام، منهم طلبين Claude بحد أقصى','Up to 3 tasks, at most 2 Claude requests')],
    quality:[t('أعلى جودة','Quality'),t('لحد ٣ مهام، ويسمح بـ Opus للقرارات الحرجة','Up to 3 tasks, Opus allowed for critical decisions')]
  }
  const preset=presetOf(config)
  const schedule=plan?executionPlan(plan.queue):null
  const calls=schedule?.calls??plan?.queue.filter(row=>row.provider!=='saved').length??0
  const counts=schedule?.providers??[]
  function batchOptions():Partial<Config>{
    return config.model==='smart'?config:{model:config.model,limit:config.limit,drafts:config.drafts,reuse:config.reuse}
  }
  async function acceptDelivery(entry:Delivery,prepare:boolean){
    const token=visit.current
    const options=batchOptions()
    edit({})
    const accepted=await service.action(id,'accept',{task:entry.id,folder:entry.folder,approved:true})
    if(token!==visit.current)return
    update(accepted)
    try{await latest.current()}catch{if(token===visit.current)notice('refresh');return}
    if(!prepare||token!==visit.current)return
    try{
      const next=await service.preview(id,options)
      if(token!==visit.current)return
      agree(false)
      preview(next)
      notice(next.queue.length?'ready':'empty')
    }catch{if(token!==visit.current)return;notice('failed')}
    requestAnimationFrame(()=>panel.current?.querySelector<HTMLElement>('[data-testid="handoff-status"]')?.focus())
  }
  // Local preview only. Sending still needs consent below the plan.
  function requestReview(entry:Delivery,extra=false){
    const again=entry.changes||rework
    toggle(true)
    selectFocus(entry.id)
    repair(again)
    edit({})
    return run(async()=>{
      const token=visit.current
      if(extra)update(await service.action(id,'extra-review',{task:entry.id,folder:entry.folder,on:true}))
      const next=await service.preview(id,{model:'review',rework:again,claudeLimit:config.claudeLimit,focus:entry.id})
      if(token!==visit.current)return
      preview(next)
      requestAnimationFrame(()=>panel.current?.querySelector<HTMLElement>('[data-testid="execution-plan"]')?.scrollIntoView({block:'nearest'}))
    })
  }
  const tasks=data.tasks.filter(row=>row.project===id)
  // The manual controls return when the orchestrator stops.
  const mandated=state?.mandate?.state==='active'
  function openFiles(task:string){
    toggle(true)
    requestAnimationFrame(()=>{
      const row=panel.current?.querySelector('[data-testid="delivery-'+CSS.escape(task)+'"]')
      row?.querySelector('details')?.setAttribute('open','')
      row?.scrollIntoView({block:'start'})
    })
  }
  return <section ref={panel} className="worker" data-testid="worker">
    <div className="worker-head">
      <div><strong>{t('شغّل الفريق على المهام الجاهزة','Run the team on ready tasks')}</strong>
        <span role="status" data-testid="worker-state">{state&&status[state.state]} {active&&state?.current} · {t('تسليمات','Deliveries')} {state?.items.length??0} · {t('طلبات آخر دفعة','Batch calls')} {state?.calls??0}</span>
      </div>
      {active&&<button disabled={busy||state?.state==='stopping'} data-testid="worker-stop" onClick={()=>run(async()=>update(await service.action(id,'stop',{run:state?.run})))}>{t('إيقاف','Stop')}</button>}
      <button data-testid="worker-toggle" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>{expanded?t('طي','Collapse'):t('التشغيل والتسليمات','Runs & deliveries')}</button>
    </div>
    {state?.error&&state.error!=='stopped'&&<p role="alert">{state.current} · {state.actor&&<bdi>{name(state.actor)} · </bdi>}{why[state.error]??state.error}</p>}
    {!!state?.issues?.length&&<div role="alert" className="worker-list">
      {state.issues.map((issue,i)=><span key={i}>{issue.id} · {issue.role&&<bdi>{name(issue.role)} · </bdi>}{why[issue.reason]}</span>)}
      <small>{t('عاين الباقي قبل إعادة التشغيل. التسليمات المحفوظة مش هتتكرر.','Preview again to retry remaining work. Saved deliveries will be skipped.')}</small>
    </div>}
    {error&&<p className="alert" role="alert">{t('تعذّر تأكيد العملية. حدّث اللوحة وراجع الملفات قبل إعادة المحاولة.','Cannot confirm. Refresh the board and check files before retrying.')} {error}</p>}
    {state?.mandate&&<Mandate now={state.occupied?state.queue.filter(row=>row.live):[]} pictures={(task,folder)=>service.pictures(id,task,folder)} like={(task,folder,name,note)=>service.example(id,task,folder,name,note)} value={state.mandate} items={state.items} project={id} data={data} t={t} busy={busy} occupied={state.occupied} open={openFiles}
      page={(task,folder,index)=>service.page(id,task,folder,index)}
      send={decide}/>}
    {expanded&&<>
      <p>{t('سيب سيرفر المكتب شغّال. تقدر تقفل التبويب. الملفات بتتحفظ في مجلد جديد لكل مهمة من غير نشر. الصفحات بتشتغل بس لما تفتح معاينتها، وفي إطار معزول.','Keep the office server running. You can close the tab. Each delivery creates a new folder. Files are never deployed. Pages run only when you open their preview, in an isolated frame.')}</p>
      <code dir="ltr">projects/{id}/generated/</code>
      {active?<div className="worker-list">{state?.queue.map((row,index)=><div key={index} className="queue-row" aria-current={row.live?'step':undefined}><strong>{row.over?t('فشلت','Failed'):row.live?t('قيد التنفيذ','Working'):t('في الطابور','Queued')}</strong> · <bdi>{row.id} · {row.owner} · {row.provider}</bdi> {row.last?t('المشروع كله','The whole project'):row.title}</div>)}</div>:<>
        <fieldset hidden={mandated} disabled={busy||mandated||!!state?.occupied}>
          <div className="worker-presets" role="group" aria-label={t('طريقة التشغيل','Run mode')}>
            {(Object.keys(modes) as (keyof typeof modes)[]).map(key=><button key={key} type="button" data-testid={'preset-'+key}
              aria-pressed={preset===key} onClick={()=>edit(presets[key])}>
              <strong>{modes[key][0]}</strong><small>{modes[key][1]}</small></button>)}
          </div>
          <details className="worker-advanced" data-testid="worker-advanced">
            <summary>{t('إعدادات متقدمة','Advanced settings')}{!preset&&<> · {t('مخصص','Custom')}</>}</summary>
          <div className="worker-fields">
            <label>{t('موديل الدفعة','Batch model')}<select data-testid="worker-model" value={config.model} onChange={e=>edit({model:e.target.value})}>
              <option value="smart">{t('تلقائي حسب المهمة','Smart · per task')}</option>
              <option value="planned">{t('حسب الخطة','As planned')}</option>
              {['sonnet','haiku','opus','instinct','antigravity',...state?.mandate?.offer.local??[]].map(m=><option key={m} value={m}>{m}</option>)}
            </select></label>
            <label>{t('أقصى عدد مهام','Task limit')}<select data-testid="worker-limit" value={config.limit} onChange={e=>edit({limit:Number(e.target.value)})}>
              {Array.from({length:16},(_,i)=><option key={i}>{i+1}</option>)}
            </select></label>
          </div>
          {config.model==='smart'&&<div className="smart-policy">
            <label>{t('حد الطلبات لكل المزوّدين معًا','Combined call limit per batch')}
              <select data-testid="worker-all-cap" value={config.callLimit??16} onChange={e=>edit({callLimit:Number(e.target.value)})}>
                {Array.from({length:17},(_,i)=><option key={i}>{i}</option>)}
              </select>
            </label>
            <small>{t('صفر يسمح بحفظ الردود السابقة فقط. الحد للدفعة الحالية ولا يقيس التكلفة أو رصيد الحساب.','Zero allows only saved replies. This batch limit cannot measure spending or account balance.')}</small>
            <label>{t('حد طلبات Claude في الدفعة','Claude call limit per batch')}
              <select data-testid="worker-cap" value={config.claudeLimit} onChange={e=>edit({claudeLimit:Number(e.target.value)})}>
                {Array.from({length:17},(_,i)=><option key={i}>{i}</option>)}
              </select>
            </label>
            <small>{t('الحد لعدد الطلبات. استهلاك التوكنز بيتغير حسب المهمة. الاختيار التلقائي بيستبدل موديلات الخطة للدفعة دي بس.','Counts calls. Token usage varies. Smart overrides planned models for this batch only.')}</small>
            <label className="worker-choice"><input type="checkbox" checked={!!config.antigravity} onChange={e=>edit({antigravity:e.target.checked})}/>{t("استخدم Antigravity للتخطيط والمهام الروتينية قبل Instinct","Use Antigravity first for planning and routine work")}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-shared" checked={config.shared} onChange={e=>edit({shared:e.target.checked})}/>{t('فضّل Instinct للمهام العادية. البوت مشترك، استخدمه للمشاريع غير السرية فقط.','Prefer Instinct for routine work and implementation. Shared bot, non-confidential projects only.')}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-balance" checked={!!config.balance} onChange={e=>edit({balance:e.target.checked})}/>{t('قدّم المهام الجاهزة المتجاورة لأصحاب الحمل الأقل عبر المشاريع، مع تثبيت المسؤول.','Prioritize adjacent ready tasks by workload across projects. Keep assigned specialists.')}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-evidence" checked={!!config.requireEvidence} onChange={e=>edit({requireEvidence:e.target.checked})}/>{t('لمهام CI العادية والتنفيذية الخاصة بالتصنيف أو إعادة المحاولة، أوقف الموديل لو مفيش عينة مطابقة ناجحة بالكامل. عينة واحدة لا تضمن الجودة.','For routine and implementation CI classification or retry tasks, hold models without a fully passing sample. One sample cannot guarantee quality.')}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-ci-benchmark" checked={!!config.ciBenchmark} onChange={e=>edit({ciBenchmark:e.target.checked})}/>{t('فضّل Sonnet لو كان أسرع في اختبار تصنيف أخطاء CI أو إعادة المحاولة. كل طلب بيتحسب من حد Claude.','Prefer Sonnet when faster in the CI classification or retry test. Each call counts toward the Claude limit.')}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-opus" checked={config.opus} onChange={e=>edit({opus:e.target.checked})}/>{t('اسمح باستخدام Opus للقرارات الحرجة','Allow Opus for critical decisions')}</label>
          </div>}
          <label className="worker-choice"><input type="checkbox" data-testid="worker-reuse" checked={config.reuse} onChange={e=>edit({reuse:e.target.checked})}/>{t('احفظ آخر رد للموظف المسؤول كملف Markdown لو متاح، من غير طلب جديد.','Reuse the latest assigned employee reply as Markdown when available, without another call.')}</label>
          <label className="worker-choice"><input type="checkbox" data-testid="worker-drafts" checked={config.drafts} onChange={e=>edit({drafts:e.target.checked})}/>{t('اسمح ببناء مسودات على تسليمات سابقة قبل اعتمادها.','Allow dependent drafts before owner acceptance.')}</label>
          </details>
          {config.model==='smart'&&state?.recovery?.map(f=>{
            if(!tasks.some(task=>task.id===f.id&&task.owner===f.owner&&task.status!=='done'))return null
            return <div key={f.id} className="smart-policy">
              <strong><bdi>{f.id} · {f.provider}</bdi></strong>
              <small>{f.reason==='pending'?t('النتيجة غير مؤكدة. راجع المهمة يدويًا.','Outcome uncertain. Review manually.'):why[f.reason]}</small>
              <small>{t('الطلب السابق ممكن يكون استهلك من الكوتة. المعاينة تستبعد البوت المشترك.','The previous call may count against quota. Recovery excludes shared bots.')}</small>
              {f.attempts>=(state?.retryLimit??0)&&<small>{why.retryLimit}</small>}
              {f.reason!=='pending'&&f.attempts<(state?.retryLimit??0)&&<button data-testid={'recover-'+f.id}
                onClick={()=>run(async()=>{agree(false);preview(undefined);preview(await service.preview(id,{...config,recover:f.id,limit:1,reuse:false,shared:false,opus:false,ciBenchmark:false}))})}>
                {t('معاينة إعادة المحاولة لمهمة واحدة','Preview single-task retry')}</button>}
            </div>
          })}
          <button data-testid="worker-preview" onClick={()=>run(async()=>{agree(false);preview(await service.preview(id,batchOptions()))})}>{t('معاينة الدفعة','Preview batch')}</button>
          {state?.items.some(e=>e.required.length>0&&tasks.some(task=>task.id===e.id&&task.status==='waiting'))&&<div className="smart-policy">
            <strong>{t('مراجعة الفريق','Team review')} · Sonnet</strong>
            <small>{t('الحد للمراجعة والتصحيح مع بعض. هيتم إرسال الملفات كاملة وسياق من المتطلبات السابقة.','Shared cap for reviews and revisions. Sends full delivery files and prerequisite context.')}</small>
            <label>{t('نطاق المراجعة','Review scope')}<select data-testid="review-focus" value={focus} onChange={e=>{selectFocus(e.target.value);edit({})}}>
              <option value="">{t('كل التسليمات','All deliveries')}</option>
              {state.items.filter(e=>e.required.length&&tasks.some(task=>task.id===e.id&&task.status==='waiting')).map(e=><option key={e.id} value={e.id}>{e.id}</option>)}
            </select></label>
            {focus&&<small>{t('لو المراجعين طلبوا تعديل، ممكن تحجز طلب للتصحيح وطلب لكل مراجع للنسخة الجديدة ضمن الحد.','After changes are requested, reserve one revision call plus one per reviewer within the cap.')}</small>}
            <label>{t('أقصى عدد طلبات للمراجعة','Review call limit')}<select data-testid="review-cap" value={config.claudeLimit} onChange={e=>edit({claudeLimit:Number(e.target.value)})}>{Array.from({length:17},(_,i)=><option key={i}>{i}</option>)}</select></label>
            <label className="worker-choice"><input type="checkbox" checked={rework} onChange={e=>{repair(e.target.checked);edit({})}}/>{t('اسمح لصاحب المهمة بالتعديل عند طلب تغييرات، بحد أقصى نسختين جديدتين','Allow the author to revise on request, up to two new versions')}</label>
            {draft&&tasks.some(task=>task.id===focus&&task.status==='waiting')&&<details className="smart-policy">
              <summary>{t('استكمال التسليم بملفات جديدة','Extend delivery with new files')} · <bdi>{draft.extensionAttempts??0}/{state.retryLimit}</bdi></summary>
              <small>{t('طلب واحد لصاحب المهمة عبر Sonnet. الملفات الحالية والاعتماديات هتتبعت كاملة. كل محاولة بتتحسب حتى لو فشلت. النسخة الجديدة تحتاج مراجعة.','One Sonnet request to the author, including existing files and prerequisites. Failed attempts count. The new version requires fresh review.')}</small>
              <label>{t('هدف الجزء الجديد','Scope of this addition')}<input maxLength={360} value={goal} onChange={e=>{setGoal(e.target.value);edit({})}}/></label>
              <label>{t('من مسار لثلاثة، افصل بفاصلة إنجليزية','1–3 new paths, comma separated')}<input dir="ltr" value={paths} maxLength={362} placeholder="src/Builds.cs, tests/BuildsTests.cs" onChange={e=>{setPaths(e.target.value);edit({})}}/></label>
              <button type="button" data-testid="extend-preview" disabled={!goal.trim()||!additions.length||additions.length>3||!config.claudeLimit||(draft.extensionAttempts??0)>=(state.retryLimit??0)} onClick={()=>run(async()=>{
                edit({})
                preview(await service.preview(id,{model:'review',focus,rework:false,claudeLimit:1,extend:{goal:goal.trim(),paths:additions}}))
              })}>{t('معاينة الاستكمال فقط','Preview addition only')}</button>
            </details>}
            <button data-testid="review-preview" onClick={()=>run(async()=>{agree(false);preview(await service.preview(id,{model:'review',rework,claudeLimit:config.claudeLimit,...(focus?{focus}:{})}))})}>{t('معاينة المراجعات','Preview reviews')}</button>
            {focus&&rework&&state.items.some(e=>e.id===focus&&e.owner==='frontend-developer'&&e.ciCode==='frontend-compile')&&<>
              <small>{t('خيار إضافي لمهمة واحدة. Sonnet يصلح ويراجع الجودة، وAntigravity يراجع الملفات المعدلة وسياق المتطلبات. ارفع حد المراجعة إلى ٣ على الأقل.','Optional for one task. Sonnet handles revision and QA review. Antigravity reviews revised files and prerequisite context. Set the review limit to at least 3.')}</small>
              <button data-testid="ci-independent-preview" onClick={()=>run(async()=>{
                agree(false)
                preview(undefined)
                preview(await service.preview(id,{model:'review',focus,rework:true,externalReview:true,claudeLimit:config.claudeLimit}))
              })}>{t('معاينة إصلاح CI بمراجع Antigravity','Preview CI repair with Antigravity review')}</button>
            </>}
          </div>}
        </fieldset>
        {state?.occupied&&<p>{t('في مشروع تاني شغّال.','Another project is running.')}</p>}
        {handoff&&<p role="status" tabIndex={-1} data-testid="handoff-status" data-result={handoff}>
          {handoff==='ready'?t('تم الاعتماد. راجع الدفعة التالية قبل الموافقة على تشغيلها.','Accepted. Review the next batch before approving a new run.'):
           handoff==='empty'?t('تم الاعتماد. لا توجد خطوات جاهزة بالإعدادات الحالية.','Accepted. No steps are ready with these settings.'):
           handoff==='refresh'?t('تم الاعتماد. حدّث اللوحة قبل المتابعة.','Accepted. Refresh the board before continuing.'):
           t('تم الاعتماد. المعاينة لم تكتمل. أعد المعاينة فقط.','Accepted. Preview failed. Retry only the preview.')}
        </p>}
        {plan&&<div className="worker-list">
          {schedule&&schedule.steps.length>0&&<section className="smart-policy" data-testid="execution-plan"
            data-calls={schedule.calls} data-saved={schedule.saved}>
            <strong>{t('خطة التنفيذ','Execution plan')}</strong>
            <div>{t('المهام','Tasks')} {schedule.tasks} · {t('الخطوات','Steps')} {schedule.steps.length} · {t('ردود محفوظة','Saved replies')} {schedule.saved}</div>
            <small>{t('بعد موافقتك هتتنفذ الخطوات بالترتيب. قبول التسليم قرار منفصل.','Steps run in order after consent. Delivery acceptance is separate.')}</small>
            {schedule.independent.length>0&&<small>
              {t('مجموعات خطوات مستقلة حسب الاعتماديات والمسؤولين فقط. التنفيذ متسلسل.','Independent by prerequisite and assignee only. Execution remains sequential.')}
              {schedule.independent.map(group=><bdi key={group[0]}> [{group.join(', ')}]</bdi>)}
            </small>}
          </section>}
          {!schedule&&plan.queue.length>0&&<p role="alert">{t('الترتيب غير متوافق مع الاعتماديات. راجع المعاينة.','Prerequisites are out of order. Review the preview.')}</p>}
          <strong data-testid="worker-count">{t('خطوات','Steps')} {plan.queue.length} · {t('طلبات بحد أقصى','Maximum calls')} {calls}</strong>
          <div className="route-counts">{counts.map(c=><bdi key={c.name}>{c.name} × {c.count}</bdi>)}</div>
          {plan.limits&&<small data-testid="worker-limits">{t('كل الطلبات','All calls')} <bdi>{calls}/{plan.limits.all}</bdi> · <bdi>Claude {plan.queue.filter(row=>['sonnet','haiku','opus'].includes(row.provider)).length}/{plan.limits.claude}</bdi> · {t('ردود محفوظة','Saved replies')} {plan.queue.length-calls}</small>}
          {Array.from(new Set(plan.queue.map(row=>row.execution.id))).map(id=>
            <ExecutionNotice key={id} id={id} t={t} batch/>)}
          {plan.queue.map((row,i)=><details key={i}>
            <summary><bdi>{i+1}. {row.id} · {row.owner} · {row.provider}</bdi> — <bdi>{row.title}</bdi>
              {schedule&&<small data-testid={'plan-step-'+i}>
                {schedule.steps[i].waits.length>0?<>{t('بعد الخطوات','After steps')} <bdi>{schedule.steps[i].waits.join(', ')}</bdi></>:t('مفيش خطوة سابقة مطلوبة في الدفعة','No prerequisite step in this batch')}
                {schedule.steps[i].inputs.length>0&&<> · {t('مدخلات سابقة','Prior inputs')} <bdi>{schedule.steps[i].inputs.join(', ')}</bdi></>}
              </small>}<small data-testid={'why-'+row.id}>{row.extend?t('إضافة ملفات','Add files'):row.review?(row.recheck?t('مراجعة النسخة المعدلة','Review revised files'):row.fix?t("تصحيح عند الحاجة","Revision if requested"):t("مراجعة مستقلة","Independent review")):tiers[row.tier??"fixed"]}</small>{row.benchmark&&<small>{t('عينة تجريبية واحدة','One synthetic sample')} <bdi>{row.benchmark.correct}/{row.benchmark.total} · {row.benchmark.ms} ms</bdi> · {t('الاختيار الأساسي','Default')} <bdi>{row.benchmark.previous}</bdi></small>}</summary>
            {row.extend&&<p dir="auto">{row.extend.goal} · <bdi>{row.extend.paths.join(', ')}</bdi></p>}
            {row.workload&&<small>{t('قيد التنفيذ عبر المشاريع','Active across projects')} {row.workload.doing} · {t('مهام جديدة سابقة للمسؤول في الدفعة','Earlier new tasks for this specialist in batch')} {row.workload.queued}</small>}
            {row.retry&&<small>{t('إعادة المحاولة','Retry')} {row.retry.attempt}/{row.retry.cap} · <bdi>{row.retry.previous} → {row.provider}</bdi></small>}
            <RouteReason policy={row.policy} t={t} batch/>
            <small>{row.provider==='saved'?t('حفظ الرد الحالي','Save existing reply'):JSON.parse(row.payload).acceptance}</small>
            <details><summary>{t('تفاصيل الطلب','Request details')}</summary><pre dir="auto">{row.payload}</pre></details>
            <small>{t('الاعتماديات','Dependencies')} · {row.after.join(', ')||'—'}</small>
          </details>)}
          {plan.blocked.map(({alternative,...b},i)=><div key={i}>
            <small>{b.id} · {why[b.reason]} {['budget','provider','cooldown'].includes(b.reason)&&<bdi>{b.provider} · {tiers[b.tier]}</bdi>}</small>
            {alternative&&<div>
              <small>{t('بديل محتمل','Possible alternative')} · <bdi>{alternative.provider}</bdi>
                {' · '}{t('يوقف تفضيل البوت المشترك ونتائج CI للدفعة كلها. راجع المعاينة الجديدة قبل الموافقة.','Disables shared bot and CI speed preferences for the whole batch. Review a fresh preview before approving.')}</small>
              <button type="button" disabled={busy} onClick={()=>edit({shared:false,ciBenchmark:false,antigravity:alternative.antigravity})}>
                {t('تعديل تفضيلات الدفعة فقط','Change batch preferences only')} · {alternative.antigravity?'Antigravity':t('بدون تفضيل Antigravity','Antigravity preference off')}
              </button>
            </div>}
          </div>)}
          {plan.queue.some(r=>r.provider.startsWith('agy:'))&&<p role='alert'>{t('راجع حصة Antigravity. حد Claude لا ينطبق عليه.','Check Antigravity quota. The Claude limit only counts Claude calls.')}</p>}
          {plan.queue.some(r=>r.provider==='instinct')&&<p role="alert">{t('Instinct متصل ببوت مشترك. متبعتش أي بيانات خاصة.','Instinct uses a shared bot. Do not include private data.')}</p>}
          {!!plan.queue.length&&<>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-consent" checked={confirm} onChange={e=>agree(e.target.checked)}/>
              {plan.queue[0]?.extend?t('أوافق على إرسال الملفات وسياق الاعتماديات إلى Sonnet وحفظ الإضافات المحددة في نسخة جديدة. راجعت الحصة وعطّلت الاستخدام الإضافي.','Send files and prerequisite context to Sonnet and save the listed additions in a new revision. I checked quota and disabled extra usage.'):plan.queue.some(r=>r.review&&r.provider.startsWith('agy:'))?t('أوافق على إرسال الملفات والسياق للمزوّدين المعروضين، بما فيها النسخة المعدلة للمراجعة. راجعت الحصتين وعطّلت الاستخدام الإضافي.','Send files and context to both listed providers, including the revised delivery for review. I checked both quotas and disabled extra usage.'):plan.queue[0]?.review?t('موافق على إرسال ملفات المهام ومتطلبات القبول وسياق الاعتماديات لـ Sonnet وتنفيذ المراجعات والتعديلات المعروضة. راجعت الحصة وعطّلت الاستخدام الإضافي.','Send task files, criteria and prerequisite context to Sonnet for the listed reviews and revisions. I checked the quota and disabled extra usage.'):calls?t('موافق على كتابة الملفات وإرسال السياق المعروض ومقتطفات من مخرجات الاعتماديات للموديلات المحددة. راجعت الحصة وعطّلت الاستخدام الإضافي.','Approve file creation and sending the displayed context plus prerequisite excerpts to the listed models. I checked quota and disabled extra usage.'):t('موافق على حفظ الردود المعروضة كملفات محلية.','Save the displayed replies as local files.')}</label>
            <button className="primary" disabled={!confirm||busy} data-testid="worker-start" onClick={()=>run(async()=>{
              update(await service.action(id,'start',{ticket:plan.ticket,consent:true}));edit({})
            })}>{t('تشغيل الدفعة','Run batch')}</button>
          </>}
        </div>}
      </>}
    </>}
    {(expanded||library)&&!!state?.items.length&&<>
      <strong>{t('ملفات الفريق','Team files')} · {state.items.reduce((n,e)=>n+e.files.length,0)}</strong>
      {state.items.map(entry=>{
        const task=tasks.find(row=>row.id===entry.id)
        const reviewed=!entry.changes&&entry.required.every(role=>entry.votes.some(v=>v.role===role&&v.verdict==='approve'))
        const ciReady=!entry.ci||entry.ci==='passed'
        const tested=ciReady&&(!entry.sql||entry.sql.status==='passed')
        const held=task?.reason!=='Review '+entry.folder
        const ready=reviewed&&tested&&task?.status==='waiting'&&task.after.every(dep=>tasks.some(t=>t.id===dep&&t.status==='done'))
        return <article className="worker-item" key={entry.folder} data-testid={'delivery-'+entry.id}>
          <details open={state.items.length===1||(wanted?entry.id===delivery:state.items.at(-1)===entry)} className="delivery-folder"><summary><strong><bdi>{entry.id}</bdi> · <bdi>{task?.title??entry.owner}</bdi> · {entry.files.length} {entry.files.length===1?t("ملف","file"):t("ملفات","files")} · {task?.status==='done'?t('مكتملة','Done'):t('للمراجعة','For review')}</strong></summary><small><bdi>{entry.owner} · {entry.provider}</bdi>{entry.tier&&<> · {tiers[entry.tier]}</>}</small>
          <div dir="auto">{entry.summary}</div>
          {entry.ci&&<div className="smart-policy"><bdi>CI · {entry.ci} {entry.ciCode}</bdi>
            {entry.ciLink&&<a href={entry.ciLink} target="_blank" rel="noopener noreferrer"><bdi>GitHub Actions · {entry.ciRevision} ↗</bdi></a>}
            {entry.ciCheck&&<>
              <small>{t('يفحص آخر تشغيل للنسخة الحالية ويسجل النتيجة. الفشل ممكن يفتح مهمة تحقيق. مفيش رفع أو إرسال للموديلات.','Checks the latest run and records evidence. Failure may open an investigation. No push or model calls.')}</small>
              <button type="button" disabled={busy||mandated||state.occupied} data-testid={'ci-check-'+entry.id} onClick={()=>run(async()=>{
                edit({});checkTask(entry.id)
                try{
                  update(await service.action(id,'ci-check',{task:entry.id,folder:entry.folder,approved:true}))
                  await latest.current()
                }catch{throw Error(t('راجع اكتمال الفحص وتطابق الملفات وتسجيل دخول GitHub على السيرفر.','Check run completion, matching files and GitHub login on the host.'))}
                finally{checkTask('')}
              })}>{checking===entry.id?t('جاري التحقق…','Checking…'):t('فحص GitHub مرة واحدة','Check GitHub once')}</button>
              {entry.ciRepair&&<button type="button" disabled={busy||mandated||state.occupied} onClick={()=>{
                toggle(true);selectFocus(entry.id);repair(true);edit({})
                requestAnimationFrame(()=>panel.current?.querySelector<HTMLButtonElement>('[data-testid="ci-independent-preview"]')?.focus())
              }}>{t('إعداد إصلاح المهمة ومراجعتها','Set up focused repair and review')}</button>}
            </>}
            <small>{t('محاولات الإصلاح','Repair attempts')} <bdi>{entry.ciAttempts??0}/{state.retryLimit}</bdi></small>
          </div>}
          {entry.sql&&<div className="smart-policy">
            <strong>{sqlLabels[entry.sql.status]}</strong>
            {entry.sql.link&&<a href={entry.sql.link} target="_blank" rel="noopener noreferrer">GitHub Actions ↗</a>}
            {entry.sql.status!=='passed'&&reviewed&&<><small>{t('راجع قائمة الملفات محليًا قبل الرفع','Check the local file list before publishing')}</small>
            <code dir="ltr">npm run project:ci -- {id} {entry.id}</code>
            <button disabled={busy} onClick={()=>run(async()=>{update(await service.status(id));await latest.current()})}>{t('تحديث النتيجة','Refresh evidence')}</button></>}
          </div>}
          {task?.status==='done'&&!!entry.pictures?.length&&<Pictures key={entry.folder} list={entry.pictures} load={()=>service.pictures(id,entry.id,entry.folder)} t={t} name={task.title} like={(name,note)=>service.example(id,entry.id,entry.folder,name,note)}/>}
          {entry.summaryDetail&&<details><summary>{t('عرض الملخص كامل','Full delivery summary')}</summary><pre dir="auto">{entry.summaryDetail}</pre></details>}
          {(!!entry.required.length||!!entry.optional?.length)&&task?.status==='waiting'&&<div className="smart-policy">
            {entry.votes.filter(v=>v.role==='coordinator').map(v=><p key={v.role} role="alert" data-testid={'clash-'+entry.id}>{finding(v.finding,t)}</p>)}
            <strong>{t('المراجعين','Reviewers')}</strong>
            {entry.required.map(role=>{
              const vote=entry.votes.find(v=>v.role===role)
              return <div key={role}><bdi>{name(role)} · {role}{vote?.provider&&" · "+vote.provider}</bdi> · {vote?.verdict==='approve'?t('وافق','Approved'):vote?t('طلب تعديل','Changes requested'):t('في الانتظار','Pending')}
                {vote&&<p dir="auto">{vote.finding}</p>}</div>
            })}
            <small>{!entry.required.length&&!held?t('مفيش مراجعة إجبارية هنا. اقرا الملفات قبل ما تعتمد.','No review is required here. Read the files before you accept.'):reviewed?t('راجع دليل الاختبارات المطلوبة قبل الاعتماد.','Verify required test evidence before accepting.'):held?t('المهمة متوقفة لسبب تاني. راجع سبب الانتظار في تفاصيل المهمة.','This task is on hold for another reason. Check the waiting reason in task details.'):t('الاعتماد بيفتح بعد موافقة المراجعين. المعاينة مش بتبعت حاجة.','You can accept after the reviewers approve. The preview sends nothing.')}</small>
            {!reviewed&&!held&&<button type="button" className="primary" disabled={busy||mandated||state.occupied} data-testid={'request-review-'+entry.id} onClick={()=>requestReview(entry)}>
              {entry.changes?t('معاينة التعديل والمراجعة','Preview revision and review'):t('معاينة مراجعة الفريق','Preview team review')}</button>}
            {!held&&!!entry.optional?.length&&(entry.extraReview?
              !entry.votes.some(v=>entry.optional?.includes(v.role))&&<button type="button" disabled={busy||mandated||state.occupied} data-testid={'extra-cancel-'+entry.id}
                onClick={()=>run(async()=>{edit({});update(await service.action(id,'extra-review',{task:entry.id,folder:entry.folder,on:false}))})}>
                {t('إلغاء المراجعة الإضافية','Cancel the extra review')}</button>:
              <button type="button" disabled={busy||mandated||state.occupied} data-testid={'extra-review-'+entry.id} onClick={()=>requestReview(entry,true)}>
                {entry.optional.includes('qa-engineer')?t('اطلب مراجعة اختبار كمان','Also request a QA review'):t('اطلب مراجعة كود كمان','Also request a code review')}</button>)}
          </div>}<details><summary>{t('المسار على الجهاز','Disk location')}</summary><code dir="ltr">{entry.folder}</code></details>
          <Tree paths={entry.files} leaf={(name,i)=><button key={name} dir="ltr" data-testid={'open-'+entry.id+'-'+i} disabled={busy}
            onClick={()=>run(async()=>show({name:entry.folder+'/'+entry.files[i],text:await service.file(id,entry.id,i)}))}>{name}</button>}/>
          {file?.name.startsWith(entry.folder+'/')&&<DocumentView key={file.name} name={file.name} text={file.text} t={t}
            live={()=>service.page(id,entry.id,entry.folder,entry.files.findIndex(name=>file.name===entry.folder+'/'+name))}/>}
          {task?.status==='waiting'&&<button disabled={busy||!ready||state.occupied} data-testid={'accept-'+entry.id} onClick={()=>run(()=>acceptDelivery(entry,false))}>{!ciReady?t('مستني نجاح CI للنسخة دي','Waiting for CI on this revision'):!reviewed?t('مستني مراجعة الفريق','Waiting for team review'):!tested?t('مستني اختبار SQL','Waiting for SQL evidence'):ready?t('اعتماد التسليم وإنهاء المهمة','Accept delivery & finish task'):t('اعتمد المهام السابقة أولًا','Accept prerequisites first')}</button>}
          {expanded&&ready&&<button type="button" disabled={busy||mandated||state.occupied} data-testid={'accept-preview-'+entry.id}
            onClick={()=>run(()=>acceptDelivery(entry,true))}>
            {t('اعتماد التسليم ومعاينة الدفعة التالية فقط','Accept delivery and preview next batch only')}
          </button>}
        </details></article>
      })}
    </>}
  </section>
}
