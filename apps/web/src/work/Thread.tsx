import type {WorkProps} from './activity'

export function Connection({work, t, busy, refresh}: WorkProps) {
  const status = {
    checking:t('جاري التحديث…','Checking connection…'),
    offline:t('الاتصال مقطوع. المسودات محفوظة لحد ما تقفل مساحة العمل.','Offline. Drafts remain until you leave the workspace.'),
    stale:t('اللوحة اتغيّرت. حدّث وراجع البيانات.','Board changed. Refresh and review the latest data.'),
    online:t('متصل محليًا','Connected locally')
  }
  return <>
    <div className="work-status" role="status" data-testid="work-status">
      {work.sending ? t('جاري التسجيل…','Recording…') : status[work.connection]}
      {(work.connection==='offline' || work.connection==='stale' || work.error) &&
        <button disabled={busy || work.sending} type="button" onClick={()=>{
          if (work.connection==='stale') refresh()
          work.retry()
        }}>{t('تحديث','Refresh')}</button>}
    </div>
    {work.error && <p className="alert" role="alert">
      {work.error==='400' ? t('راجع البيانات المكتوبة.','Check the entered fields.') :
        t('تعذّر تأكيد الحفظ. راجع السجل قبل أي محاولة جديدة.','Save unconfirmed. Check the log before trying again.')}
    </p>}
  </>
}

export function Thread(props:WorkProps & {taskId:string}) {
  const {taskId, work, t, busy} = props
  const draft = work.draft(taskId)
  const {kind, action, target, diff} = draft
  const items = work.events.filter(event=>event.taskId===taskId)
  const names = {
    note:t('رسالة','Message'), summary:t('ملخص اجتماع يدوي','Manual meeting summary'),
    review:t('طلب مراجعة','Review request'), decision:t('قرار','Decision')
  }
  return <section className="thread" aria-labelledby="thread-heading">
    <h3 id="thread-heading">{t('محادثة المهمة','Task conversation')}</h3>
    <Connection {...props}/>
    {!items.length && work.connection==='online' && <p>{t('لسه مفيش رسائل.','No messages yet.')}</p>}
    {!!items.length && <ol className="activity-list" tabIndex={0} aria-live="polite">
      {items.map(event=><li key={event.seq} data-testid={'event-'+event.seq}>
        <strong>{names[event.kind]} <bdi>#{event.seq}</bdi></strong>
        <small>{new Date(event.at).toLocaleString(t('ar-EG','en'))}</small>
        <p dir="auto">{event.kind==='review' ? event.action+' · '+event.target :
          event.kind==='decision' ? (event.decision==='approve'?t('موافقة','Approved'):t('رفض','Rejected'))+' #'+event.review :
          event.text}</p>
      </li>)}
    </ol>}
    <form onSubmit={e=>{
      e.preventDefault()
      if (kind==='review') void work.send({taskId,kind,action,target,diff,cost:0})
      else void work.send({taskId,kind,text:draft[kind]})
    }}>
      <fieldset disabled={busy || work.sending}>
        <label>{t('نوع المشاركة','Entry type')}
          <select data-testid="activity-kind" value={kind}
            onChange={e=>work.edit(taskId,{kind:e.target.value as typeof kind})}>
            {(['note','summary','review'] as const).map(k=><option key={k} value={k}>{names[k]}</option>)}
          </select>
        </label>
        {kind==='review' ? <>
          <label>{t('الإجراء','Action')}
            <input required dir="auto" maxLength={120} data-testid="review-action" value={action} onChange={e=>work.edit(taskId,{action:e.target.value})}/>
          </label>
          <label>{t('الهدف','Target')}
            <input required dir="auto" maxLength={220} data-testid="review-target" value={target} onChange={e=>work.edit(taskId,{target:e.target.value})}/>
          </label>
          <label>{t('التغيير المقترح','Proposed diff')}
            <input required dir="auto" maxLength={600} data-testid="review-diff" value={diff} onChange={e=>work.edit(taskId,{diff:e.target.value})}/>
          </label>
          <small>{t('التكلفة صفر. المراجعة محلية ومش بتنفّذ الإجراء.','Cost 0. Local review only. No action will run.')}</small>
        </> : <label>{names[kind]}
          <input required maxLength={600} dir="auto" data-testid="activity-text" value={draft[kind]}
            onChange={e=>work.edit(taskId,{[kind]:e.target.value})}/>
        </label>}
      </fieldset>
      <small>{t('ما تكتبش كلمات مرور أو مفاتيح. المسودات بتتمسح لما تقفل الصفحة.','Keep secrets out. Closing the page clears drafts.')}</small>
      <button data-testid="activity-send" className="primary" disabled={busy || work.sending || work.connection!=='online'}>
        {kind==='review' ? t('طلب مراجعة محلية','Request local review') : t('تسجيل محلي','Record locally')}
      </button>
    </form>
  </section>
}
