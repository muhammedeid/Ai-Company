import {useRef,useState} from 'react'
import type {Client,RevisionPlan} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'

type Props={id:string;tag:string;t:Translate;review:NonNullable<Client['reviewPlan']>;refresh:()=>Promise<void>}
export function PlanReview({id,tag,t,review,refresh}:Props){
  const box=useRef<HTMLDialogElement>(null)
  const [plan,show]=useState<RevisionPlan>()
  const [busy,wait]=useState(false)
  const [failed,fail]=useState(false)
  const [saved,done]=useState(false)
  async function request(approval=''){
    if(busy)return
    wait(true);fail(false)
    if(!approval){show(undefined);done(false);box.current?.showModal()}
    try{
      const result=await review(id,approval,tag)
      if(approval){done(true);show(undefined);await refresh()}
      else show(result)
    }catch{fail(true);show(undefined)}
    finally{wait(false)}
  }
  return <>
    <button data-testid="plan-review" disabled={busy} onClick={()=>request()}>{t('تحسين الخطة','Optimize plan')}</button>
    <dialog className="repair-plan" aria-labelledby="repair-title" ref={box} onCancel={e=>{if(busy)e.preventDefault()}}>
      <h2 id="repair-title">{t('مراجعة الخطة','Review changes')} · <bdi>{id}</bdi></h2>
      <div className="repair-body" data-testid="plan-diff">
        {busy&&<p role="status">{t('لحظة…','Working…')}</p>}
        {failed&&<p role="alert">{t('حدّث اللوحة وراجع الخطة تاني.','Refresh the board and review again.')}</p>}
        {saved&&<p role="status">{t('تم حفظ الخطة. مفيش مهام اتشغّلت.','Plan saved. No tasks were run.')}</p>}
        {plan&&<p>{plan.changes.length?t('مراجعة محلية للمهام المنتظرة. راجع التكليفات والاعتماديات قبل الحفظ.','Local review of pending tasks. Check owners and dependencies before applying.'):t('مفيش تعديلات مقترحة بالقواعد الحالية.','No changes suggested by the current rules.')}</p>}
        {plan?.changes.map(({task,previous})=><article key={task.id}>
          <strong>{previous?t('تعديل','Change'):t('جديد','New')} · <bdi>{task.id} · {task.owner}</bdi></strong>
          <div dir="auto">{task.title}</div>
          {previous&&<small>{t('قبل','Before')} · <bdi>{previous.after.join(', ')||'—'} / {previous.modelId||previous.route}</bdi></small>}
          <small>{t('يعتمد على','Depends on')} · <bdi>{task.after.join(', ')||'—'}</bdi> · <bdi>{task.route} / {task.modelId}</bdi></small>
          {previous&&previous.acceptance!==task.acceptance&&<small>{t('معيار القبول السابق','Previous acceptance')} · <bdi>{previous.acceptance}</bdi></small>}
          <div dir="auto">{task.acceptance}</div>
          <small dir="auto">{task.rationale}</small>
        </article>)}
      </div>
      <div className="hub-tools">
        <button disabled={busy} data-testid="plan-close" onClick={()=>box.current?.close()}>{t('إغلاق','Close')}</button>
        {!!plan?.changes.length&&<button className="primary" data-testid="plan-apply" disabled={busy} onClick={()=>request(plan.revision)}>{t('اعتماد التعديلات','Apply changes')} · {plan.changes.length}</button>}
      </div>
    </dialog>
  </>
}
