import type {Translate} from './dashboard/Projects'

export type MakerRecord={tasks:number;first:number;returned:number;defects:number;minutes:number|null;reviews:number;caught:number;missed:number}
const names:Record<string,string>={opus:'Claude Opus',sonnet:'Claude Sonnet',haiku:'Claude Haiku',google:'Antigravity'}

// The numbers that the orchestrator itself reads before it assigns work.
export function MakerRecords({rows,t}:{rows:Record<string,MakerRecord>;t:Translate}){
  const list=Object.entries(rows)
  return <section className="maker-records" data-testid="maker-records" aria-labelledby="maker-records-title">
    <h3 id="maker-records-title">{t('سجل الشغل الفعلي','Record of real work')}</h3>
    <p>{t('من التفويضات في آخر 30 يوم على الجهاز ده. المنسق بيقرا الأرقام دي قبل ما يوزّع المهام.','From mandates in the last 30 days on this computer. The orchestrator reads these numbers before it assigns tasks.')}</p>
    {!list.length?<p>{t('لسه مفيش مهام خلصت بتفويض.','No task has finished under a mandate yet.')}</p>:
    <div className="provider-list">{list.map(([id,r])=><div className="provider-item" key={id} data-testid={'record-'+id}>
      <div className="provider-heading"><strong dir="ltr">{names[id]??id.replace(/^local:/,'')}</strong></div>
      <dl>
        {!!(r.tasks||r.returned)&&<><div><dt>{t('مهام اتقبلت','Accepted tasks')}</dt><dd>{r.tasks}</dd></div>
        <div><dt>{t('اتقبلت من أول مرة','Accepted first time')}</dt><dd>{r.first}</dd></div>
        <div><dt>{t('مرات رجوع للتصليح','Times sent back')}</dt><dd>{r.returned}</dd></div>
        <div><dt>{t('عيوب لقاها الاختبار','Defects found by testing')}</dt><dd>{r.defects}</dd></div></>}
        {r.minutes!==null&&<div><dt>{t('الوقت المعتاد بالدقايق','Usual minutes')}</dt><dd>{r.minutes}</dd></div>}
        {!!r.reviews&&<><div><dt>{t('مراجعات','Reviews')}</dt><dd>{r.reviews}</dd></div>
        <div><dt>{t('عيوب مسكها كمراجع','Caught as a reviewer')}</dt><dd>{r.caught}</dd></div>
        <div><dt>{t('عيوب فاتته كمراجع','Missed as a reviewer')}</dt><dd>{r.missed}</dd></div></>}
      </dl></div>)}</div>}
  </section>
}
