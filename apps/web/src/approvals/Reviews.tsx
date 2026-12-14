import {Connection} from '../work/Thread'
import type {WorkProps} from '../work/activity'

export function Reviews(props: WorkProps) {
  const {work, t, busy} = props
  const reviews = work.events.filter(event=>event.kind==='review').reverse()
  const decisions = new Map<number,'approve'|'reject'>()
  for (const event of work.events) {
    if (event.kind==='decision') decisions.set(event.review,event.decision)
  }
  return <section className="reviews">
    <p>{t('القرارات بتتسجّل محليًا فقط. مفيش تنفيذ أو منح صلاحيات.','Decisions are local records only. No execution or permission grants.')}</p>
    <Connection {...props}/>
    {!reviews.length && work.connection==='online' && <article>{t('لسه مفيش طلبات مراجعة.','No review requests yet.')}</article>}
    {reviews.map(item=>{
      if (item.kind!=='review') return null
      const {seq, taskId, revision, expires} = item
      const outcome = decisions.get(seq)
      const stale = revision!==work.tag || work.connection==='stale'
      const expired = expires<=work.now
      const blocked = stale || expired || busy || work.sending || work.connection!=='online'
      function record(decision:'approve'|'reject') {
        if (!blocked && !outcome && Date.now()<expires)
          void work.send({taskId,kind:'decision',review:seq,decision})
      }
      return <article key={seq} data-testid={'review-'+seq}>
        <h2>{t('طلب مراجعة','Review')} <bdi>#{seq} · {taskId}</bdi></h2>
        <dl>
          <dt>{t('الإجراء','Action')}</dt><dd dir="auto">{item.action}</dd>
          <dt>{t('الهدف','Target')}</dt><dd dir="auto">{item.target}</dd>
          <dt>{t('التكلفة','Cost')}</dt><dd>{item.cost}</dd>
          <dt>{t('التغيير','Diff')}</dt><dd><pre dir="auto">{item.diff}</pre></dd>
          <dt>{t('نسخة اللوحة','Board revision')}</dt><dd dir="ltr"><code>{revision}</code></dd>
          <dt>{t('انتهاء الصلاحية','Expires')}</dt><dd>{new Date(expires).toLocaleString(t('ar-EG','en'))}</dd>
        </dl>
        {outcome ? <strong role="status" data-testid={'decision-'+seq}>
          {outcome==='approve'?t('اتسجّلت الموافقة','Approval recorded'):t('اتسجّل الرفض','Rejection recorded')}
        </strong> : <>
          {(expired || stale) && <p className="needs">
            {expired?t('انتهت الصلاحية. اطلب مراجعة جديدة.','Expired. Request a new review.'):
              t('نسخة قديمة. راجع اللوحة واطلب مراجعة جديدة.','Stale revision. Check the board and request a new review.')}
          </p>}
          <div className="decision-actions">
            <button className="primary" disabled={blocked} data-testid={'approve-'+seq} onClick={()=>record('approve')}>
              {t('تسجيل الموافقة','Record approval')}
            </button>
            <button disabled={blocked} data-testid={'reject-'+seq} onClick={()=>record('reject')}>
              {t('تسجيل الرفض','Record rejection')}
            </button>
          </div>
        </>}
      </article>
    })}
  </section>
}
