import {Tree,DocumentView} from './Documents'
import {useEffect,useRef,useState} from 'react'
import type {Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import './worker.css'

type Config={shared:boolean;opus:boolean;claudeLimit:number;model:string;limit:number;reuse:boolean;drafts:boolean}
type Row={tier?:string;id:string;owner:string;provider:string;title:string}
type Delivery={tier?:string;id:string;folder:string;files:string[];summary:string;provider:string;owner:string}
type State={issues?:{id:string;reason:string}[];state:string;run?:string;current?:string;error?:string;calls:number;occupied:boolean;items:Delivery[];queue:Row[]}
type Plan={ticket:string;queue:(Row & {after:string[];payload:string})[];blocked:{id:string;reason:string;provider:string;tier:string}[]}
export type WorkerService={
  status:(id:string)=>Promise<State>
  preview:(id:string,config:Partial<Config>)=>Promise<Plan>
  action:(id:string,action:'start'|'stop'|'accept',body:object)=>Promise<State>
  file:(id:string,task:string,index:number)=>Promise<string>
}
type Props={library:boolean;id:string;data:Snapshot;t:Translate;service:WorkerService;refresh:()=>Promise<void>}

export function Worker({library,id,data,t,service,refresh}:Props){
  const [config,set]=useState<Config>({model:'smart',shared:false,opus:false,claudeLimit:2,limit:3,reuse:true,drafts:false})
  const [state,update]=useState<State>()
  const [plan,preview]=useState<Plan>()
  const [confirm,agree]=useState(false)
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [file,show]=useState<{name:string;text:string}>()
  const [expanded,toggle]=useState(false)
  const latest=useRef(refresh)
  latest.current=refresh
  const active=state?.state==='running'||state?.state==='stopping'
  const previous=useRef('')
  useEffect(()=>{
    let alive=true
    let timer:number
    async function poll(){
      try{
        const next=await service.status(id)
        if(!alive)return
        update(next)
        const key=[next.items.length,next.state,next.current].join('/')
        if(previous.current!==key){
          if(previous.current||next.current||next.items.some(e=>['todo','doing'].includes(data.tasks.find(task=>task.id===e.id)?.status??'')))await latest.current()
          previous.current=key
        }
        if(alive&&next.occupied)timer=window.setTimeout(poll,1100)
      }catch{if(alive)fail('load')}
    }
    if(!busy)void poll()
    return ()=>{alive=false;clearTimeout(timer)}
  },[id,service,busy])
  function edit(next:Partial<Config>){set({...config,...next});preview(undefined);agree(false)}
  async function run(fn:()=>Promise<void>){
    if(busy)return
    wait(true);fail('')
    try{await fn()}catch(e){fail(e instanceof Error?e.message:'error');edit({})}
    finally{wait(false)}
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
  const why:Record<string,string>={
    capacity:t('وصلنا لحد المهام اللي شغالة مع بعض','Concurrent task limit reached'),
    format:t('الرد مش مستند Markdown أو JSON سليم','Expected a Markdown document or valid JSON'),
    'file-count':t('الرد لازم يحتوي من ملف لستة','Expected one to six files'),
    summary:t('ملخص التسليم ناقص أو طويل','Invalid delivery summary'),
    content:t('محتوى ملف ناقص أو أكبر من الحد','Empty or oversized file'),
    readonly:t('الموظف مسموح له بتقرير نصي بس','Role restricted to text reports'),
    duplicate:t('أسماء الملفات متعارضة','Conflicting filenames'),
    budget:t('وصلت لحد طلبات Claude للدفعة','Claude batch limit reached'),
    dependencies:t('مستنية الاعتماديات','Needs prerequisites'),provider:t('الموديل مش متاح أو فشل الطلب. راجع الدخول والحدود.','Provider unavailable or failed. Check login and limits.'),
    inactive:t('موظف غير نشط','Employee inactive'),waiting:t('متوقفة','On hold'),
    'invalid-output':t('صيغة الملفات غير صالحة','Invalid file response'),unsafe:t('محتوى محتمل يكون حساس','Potentially sensitive content'),
    path:t('مسار غير مسموح','Unsafe path'),modified:t('الملف اتغيّر على الجهاز','File changed on disk'),
    storage:t('راجع مساحة القرص وصلاحيات المجلد','Check disk and folder permissions'),
    changed:t('المهمة أو الغرفة اتغيّرت','Room or task changed'),limit:t('السياق أكبر من الحد','Context too large')
  }
  const calls=plan?.queue.filter(row=>row.provider!=='saved').length??0
  const counts=['saved','instinct','haiku','sonnet','opus'].map(name=>({name,count:plan?.queue.filter(r=>r.provider===name).length??0})).filter(x=>x.count)
  const tasks=data.tasks.filter(row=>row.project===id)
  return <section className="worker" data-testid="worker">
    <div className="worker-head">
      <div><strong>{t('التشغيل في الخلفية','Background work')}</strong>
        <span role="status" data-testid="worker-state">{state&&status[state.state]} {active&&state?.current} · {t('تسليمات','Deliveries')} {state?.items.length??0} · {t('طلبات آخر دفعة','Batch calls')} {state?.calls??0}</span>
      </div>
      {active&&<button disabled={busy||state?.state==='stopping'} data-testid="worker-stop" onClick={()=>run(async()=>update(await service.action(id,'stop',{run:state?.run})))}>{t('إيقاف','Stop')}</button>}
      <button data-testid="worker-toggle" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>{expanded?t('طي','Collapse'):t('إدارة التشغيل والملفات','Manage runs & files')}</button>
    </div>
    {state?.error&&state.error!=='stopped'&&<p role="alert">{state.current} · {why[state.error]??state.error}</p>}
    {!!state?.issues?.length&&<div role="alert" className="worker-list">
      {state.issues.map(issue=><span key={issue.id}>{issue.id} · {why[issue.reason]}</span>)}
      <small>{t('عاين الباقي قبل إعادة التشغيل. التسليمات المحفوظة مش هتتكرر.','Preview again to retry remaining work. Saved deliveries will be skipped.')}</small>
    </div>}
    {error&&<p className="alert" role="alert">{t('تعذّر تأكيد العملية. حدّث اللوحة وراجع الملفات قبل إعادة المحاولة.','Cannot confirm. Refresh the board and check files before retrying.')} {error}</p>}
    {expanded&&<>
      <p>{t('سيب سيرفر المكتب شغّال. تقدر تقفل التبويب. الملفات بتتحفظ في مجلد جديد لكل مهمة من غير تنفيذ أو نشر.','Keep the office server running. You can close the tab. Each delivery creates a new folder. Files are never run or deployed.')}</p>
      <code dir="ltr">projects/{id}/generated/</code>
      {active?<div className="worker-list">{state?.queue.map(row=><div key={row.id} className="queue-row" aria-current={state?.current===row.id?'step':undefined}><strong>{state?.current===row.id?t('قيد التنفيذ','Working'):t('في الطابور','Queued')}</strong> · <bdi>{row.id} · {row.owner} · {row.provider}</bdi> {row.title}</div>)}</div>:<>
        <fieldset disabled={busy||!!state?.occupied}>
          <div className="worker-fields">
            <label>{t('موديل الدفعة','Batch model')}<select data-testid="worker-model" value={config.model} onChange={e=>edit({model:e.target.value})}>
              <option value="smart">{t('تلقائي حسب المهمة','Smart · per task')}</option>
              <option value="planned">{t('حسب الخطة','As planned')}</option>
              {['sonnet','haiku','opus','instinct'].map(m=><option key={m} value={m}>{m}</option>)}
            </select></label>
            <label>{t('أقصى عدد مهام','Task limit')}<select data-testid="worker-limit" value={config.limit} onChange={e=>edit({limit:Number(e.target.value)})}>
              {Array.from({length:16},(_,i)=><option key={i}>{i+1}</option>)}
            </select></label>
          </div>
          {config.model==='smart'&&<div className="smart-policy">
            <label>{t('حد طلبات Claude في الدفعة','Claude call limit per batch')}
              <select data-testid="worker-cap" value={config.claudeLimit} onChange={e=>edit({claudeLimit:Number(e.target.value)})}>
                {Array.from({length:17},(_,i)=><option key={i}>{i}</option>)}
              </select>
            </label>
            <small>{t('الحد لعدد الطلبات. استهلاك التوكنز بيتغير حسب المهمة. الاختيار التلقائي بيستبدل موديلات الخطة للدفعة دي بس.','Counts calls. Token usage varies. Smart overrides planned models for this batch only.')}</small>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-shared" checked={config.shared} onChange={e=>edit({shared:e.target.checked})}/>{t('فضّل Instinct للمهام العادية. البوت مشترك، استخدمه للمشاريع غير السرية فقط.','Prefer Instinct for routine work and implementation. Shared bot, non-confidential projects only.')}</label>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-opus" checked={config.opus} onChange={e=>edit({opus:e.target.checked})}/>{t('اسمح باستخدام Opus للقرارات الحرجة','Allow Opus for critical decisions')}</label>
          </div>}
          <label className="worker-choice"><input type="checkbox" data-testid="worker-reuse" checked={config.reuse} onChange={e=>edit({reuse:e.target.checked})}/>{t('احفظ آخر رد للموظف المسؤول كملف Markdown لو متاح، من غير طلب جديد.','Reuse the latest assigned employee reply as Markdown when available, without another call.')}</label>
          <label className="worker-choice"><input type="checkbox" data-testid="worker-drafts" checked={config.drafts} onChange={e=>edit({drafts:e.target.checked})}/>{t('اسمح ببناء مسودات على تسليمات سابقة قبل اعتمادها.','Allow dependent drafts before owner acceptance.')}</label>
          <button data-testid="worker-preview" onClick={()=>run(async()=>{agree(false);preview(await service.preview(id,config.model==='smart'?config:{model:config.model,limit:config.limit,drafts:config.drafts,reuse:config.reuse}))})}>{t('معاينة الدفعة','Preview batch')}</button>
        </fieldset>
        {state?.occupied&&<p>{t('في مشروع تاني شغّال.','Another project is running.')}</p>}
        {plan&&<div className="worker-list">
          <strong data-testid="worker-count">{t('مهام','Tasks')} {plan.queue.length} · {t('طلبات بحد أقصى','Maximum calls')} {calls}</strong>
          <div className="route-counts">{counts.map(c=><bdi key={c.name}>{c.name} × {c.count}</bdi>)}</div>
          {plan.queue.map(row=><details key={row.id}>
            <summary><bdi>{row.id} · {row.owner} · {row.provider}</bdi> — {row.title}<small data-testid={'why-'+row.id}>{tiers[row.tier??'fixed']}</small></summary>
            <small>{row.provider==='saved'?t('حفظ الرد الحالي','Save existing reply'):JSON.parse(row.payload).acceptance}</small>
            <details><summary>{t('تفاصيل الطلب','Request details')}</summary><pre dir="auto">{row.payload}</pre></details>
            <small>{t('الاعتماديات','Dependencies')} · {row.after.join(', ')||'—'}</small>
          </details>)}
          {plan.blocked.map(b=><small key={b.id}>{b.id} · {why[b.reason]} {['budget','provider'].includes(b.reason)&&<bdi>{b.provider} · {tiers[b.tier]}</bdi>}</small>)}
          {plan.queue.some(r=>r.provider==='instinct')&&<p role="alert">{t('Instinct متصل ببوت مشترك. متبعتش أي بيانات خاصة.','Instinct uses a shared bot. Do not include private data.')}</p>}
          {!!plan.queue.length&&<>
            <label className="worker-choice"><input type="checkbox" data-testid="worker-consent" checked={confirm} onChange={e=>agree(e.target.checked)}/>
              {calls?t('موافق على كتابة الملفات وإرسال السياق المعروض ومقتطفات من مخرجات الاعتماديات للموديلات المحددة. راجعت الحصة وعطّلت الاستخدام الإضافي.','Approve file creation and sending the displayed context plus prerequisite excerpts to the listed models. I checked quota and disabled extra usage.'):t('موافق على حفظ الردود المعروضة كملفات محلية.','Save the displayed replies as local files.')}</label>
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
        const ready=task?.status==='waiting'&&task.after.every(dep=>tasks.some(t=>t.id===dep&&t.status==='done'))
        return <article className="worker-item" key={entry.folder} data-testid={'delivery-'+entry.id}>
          <details open={state.items.length===1||state.items.at(-1)===entry} className="delivery-folder"><summary><strong><bdi>{entry.id} · {task?.title??entry.owner}</bdi> · {entry.files.length} {t("ملفات","files")} · {task?.status==='done'?t('مكتملة','Done'):t('للمراجعة','For review')}</strong></summary><small>{entry.owner} · {entry.provider}</small>
          {entry.tier&&<small>{tiers[entry.tier]}</small>}
          <div dir="auto">{entry.summary}</div><details><summary>{t('المسار على الجهاز','Disk location')}</summary><code dir="ltr">{entry.folder}</code></details>
          <Tree paths={entry.files} leaf={(name,i)=><button key={name} dir="ltr" data-testid={'open-'+entry.id+'-'+i} disabled={busy}
            onClick={()=>run(async()=>show({name:entry.folder+'/'+entry.files[i],text:await service.file(id,entry.id,i)}))}>{name}</button>}/>
          {file?.name.startsWith(entry.folder+'/')&&<DocumentView key={file.name} name={file.name} text={file.text} t={t}/>}
          {task?.status==='waiting'&&<button disabled={busy||!ready||state.occupied} data-testid={'accept-'+entry.id} onClick={()=>run(async()=>{
            update(await service.action(id,'accept',{task:entry.id,folder:entry.folder,approved:true}));await latest.current();edit({})
          })}>{ready?t('اعتماد التسليم وإنهاء المهمة','Accept delivery & finish task'):t('اعتمد المهام السابقة أولًا','Accept prerequisites first')}</button>}
        </details></article>
      })}
    </>}
  </section>
}
