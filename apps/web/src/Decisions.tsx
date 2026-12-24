import {useEffect,useState} from 'react'
import type {Snapshot} from './dashboard/client'
import type {Translate} from './dashboard/Projects'
import type {WorkerService} from './rooms/Worker'
import {RouteReason} from './RouteReason'
import './decisions.css'
import {nextStep} from './next-step.mjs'
import {advice} from './step-copy'

type Props={data:Snapshot;service:WorkerService;t:Translate;visit:(owner:string,id:string)=>void;busy:boolean}
type Report=Awaited<ReturnType<WorkerService['status']>>

export function Decisions({data,service,t,visit,busy}:Props){
  const [id,choose]=useState('')
  const projects=data.projects.filter(p=>p.id!=='company'&&!p.archived)
  const current=projects.find(p=>p.id===id)?.id??''
  return <details className="decisions" data-testid="ceo-decisions">
    <summary>{t('تقرير تفصيلي لمشروع','Detailed project report')}</summary>
    <label>{t('مشروع الفريق','Team project')}
      <select value={current} onChange={e=>choose(e.target.value)} disabled={!projects.length}>
        <option value="">{projects.length?t('اختر مشروعًا','Select a project'):t('لا توجد مشاريع نشطة','No active projects')}</option>
        {projects.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}
      </select>
    </label>
    {current&&<ReportView key={current} id={current} {...{data,service,t,visit,busy}}/>}
  </details>
}

function ReportView({id,data,service,t,visit,busy}:Props&{id:string}){
  const [report,set]=useState<Report>()
  const [failed,error]=useState(false)
  const [version,refresh]=useState(0)
  useEffect(()=>{
    let active=true
    set(undefined)
    error(false)
    service.status(id).then(value=>{if(active)set(value)},()=>{if(active)error(true)})
    return ()=>{active=false}
  },[id,service,version])
  const labels:Record<string,string>={
    running:t('قيد التنفيذ','Running'),complete:t('انتهت الدفعة','Batch finished'),
    failed:t('فشلت الدفعة','Failed'),partial:t('اكتملت جزئيًا','Partial'),
    stopped:t('متوقفة','Stopped'),stopping:t('جارٍ الإيقاف','Stopping'),
    interrupted:t('انقطع التشغيل','Interrupted'),idle:t('لا يوجد تشغيل سابق','No previous run')
  }
  const live=report?.state==='running'||report?.state==='stopping'
  const tasks=new Map(data.tasks.filter(task=>task.project===id).map(task=>[task.id,task]))
  const issues=new Map<string,string>()
  for(const row of report?.issues??[])issues.set(row.id,row.reason)
  if(report?.error&&report.current)issues.set(report.current,report.error)
  for(const row of report?.recovery??[]){
    if(!live||!report?.queue.some(x=>x.live&&x.id===row.id))issues.set(row.id,row.reason)
  }
  for(const item of report?.items??[]){
    if(item.ci&&item.ci!=='passed'&&!issues.has(item.id))issues.set(item.id,item.ciCode??('CI · '+item.ci))
  }
  const step=nextStep(id,data.tasks,report)
  const hints=advice(t)
  function link(taskId:string){
    const task=tasks.get(taskId)
    return task?<button type="button" disabled={busy} onClick={()=>visit(task.owner,taskId)}><bdi>{taskId}</bdi> · {task.title}</button>:<bdi>{taskId}</bdi>
  }
  return <>
    <div className="decision-head">
      <strong role="status">{failed?t('تعذر تحميل السجل','Could not load report'):report?labels[report.state]??report.state:t('جارٍ التحميل','Loading…')}</strong>
      <button type="button" disabled={!failed&&!report} onClick={()=>refresh(v=>v+1)}>{t('تحديث السجل','Refresh report')}</button>
    </div>
    {report&&<>
      {step&&<article>
        <strong>{t('الخطوة المقترحة','Suggested next step')}</strong>
        {link(step.id)}
        <span>{hints[step.action]}</span>
        {step.reviewers&&<bdi>{step.reviewers.join(' · ')}</bdi>}
        {step.dependency&&link(step.dependency)}
      </article>}
      <div className="decision-metrics">
        <span>{t('محاولات آخر دفعة','Last batch attempts')} <b>{report.calls}</b></span>
        <span>{t('تسليمات المشروع','Project deliveries')} <b>{report.items.length}</b></span>
        <span>{t('مهام للمتابعة','Tasks to check')} <b>{issues.size}</b></span>
      </div>
      {report.error&&!report.current&&<p role="alert"><bdi>{report.error}</bdi></p>}
      {issues.size>0&&<section>
        <h3>{t('راجع المهام دي في التشغيل والتسليمات','Review in Runs & deliveries')}</h3>
        {Array.from(issues,([taskId,reason])=>{
          const f=report.recovery?.find(r=>r.id===taskId)
          return <article key={taskId}>{link(taskId)}
            <small><bdi>{reason}</bdi> {f&&<bdi> · {f.provider} · {t('إعادات المحاولة','Retries')} {f.attempts}/{report.retryLimit}</bdi>}</small>
            {reason==='pending'&&<small>{t('النتيجة غير مؤكدة. راجعها قبل الإرسال.','Outcome uncertain. Check before resending.')}</small>}
          </article>
        })}
      </section>}
      {live&&report.queue.map((row,i)=><article key={i}>
        <strong>{row.over?t('فشلت','Failed'):row.live?t('قيد التنفيذ','In progress'):t('في الانتظار','Queued')}</strong>
        {link(row.id)}<bdi>{row.owner} · {row.provider}</bdi>
        <RouteReason t={t} policy={row.policy}/>
      </article>)}
      {!!report.items.length&&<section>
        <h3>{t('آخر تسليم لكل مهمة','Latest delivery per task')}</h3>
        <small>{t('التسليم لا يعني القبول. سبب التوجيه يظهر لو اتسجل وقت التشغيل.','Delivery does not imply acceptance. Routing reasons appear when recorded.')}</small>
        {[...report.items].reverse().map(row=><article key={row.id}>
          {link(row.id)}
          <bdi>{row.owner} · {row.provider==='saved'?t('رد محفوظ','Saved reply'):row.provider}</bdi>
          {row.ci&&<small><bdi>CI · {row.ci} {row.ciCode}</bdi> · {t('محاولات الإصلاح','Repair attempts')} <bdi>{row.ciAttempts??0}/{report.retryLimit}</bdi></small>}
          {row.ci&&row.votes.map(v=><small key={v.role}><bdi>{v.role} · {v.provider??'—'} · {v.verdict}</bdi></small>)}
          <RouteReason t={t} policy={row.policy}/>
        </article>)}
      </section>}
    </>}
  </>
}
