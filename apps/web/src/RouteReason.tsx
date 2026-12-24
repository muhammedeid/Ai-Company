import type {Translate} from './dashboard/Projects'

export type Policy={
  rule:'ciSample'|'shared'|'local'|'plan'|'opus'|'routine'|'risk'|'standard'|'workshop'
  call?:number
  limit?:number
  evidence?:{passed:number;total:number}
  sample?:{run:string;passed:number;total:number;ms:number}
}

export function RouteReason({policy,t,batch=false}:{policy?:Policy;t:Translate;batch?:boolean}){
  if(!policy)return null
  const reasons={
    ciSample:t('مقارنة CI مفعّلة. الترشيح حسب زمن الإجابة الصحيحة في العينة.','CI comparison enabled. Ranked by response time among correct samples.'),
    shared:t('سمحت بالبوت المشترك للمهمة دي. راجع المحتوى قبل الموافقة.','Shared bot enabled for this task. Review the content before approval.'),
    local:t('اخترت الموديل بتاعك للمستندات والاختبارات العادية.','You chose your own model for ordinary documents and tests.'),
    plan:t('تم اختيار Antigravity للتخطيط أو المهام الروتينية.','Antigravity is enabled for planning or routine work.'),
    opus:t('تم تفعيل Opus للمهام الحرجة.','Opus is enabled for critical decisions.'),
    routine:t('Haiku متاح لمهمة روتينية.','Haiku is available for routine work.'),
    risk:t('قاعدة المخاطر بتوجّه المهمة دي لـ Sonnet.','Risk policy routes this task to Sonnet.'),
    workshop:t('بيشتغل في ورشة: ملفات حقيقية وصور للصفحة وجولة تحسين.','Works in a workshop: real files, pictures of the page and a round of improvement.'),
    standard:t('Sonnet هو الاختيار الافتراضي حسب القواعد الحالية.','Sonnet is the default under the current rules.')
  }
  const s=policy.sample
  return <div data-testid="route-reason">
    <small>{reasons[policy.rule]}</small>
    {policy.evidence&&<small>{t('اجتاز عينة CI المطلوبة','Required CI sample passed')} · <bdi>{policy.evidence.passed}/{policy.evidence.total}</bdi></small>}
    {batch&&policy.call!==undefined&&<div><small>{t('طلب Claude ضمن حد الدفعة','Claude call within batch cap')} <bdi>{policy.call} / {policy.limit}</bdi> · {t('الحصة الفعلية غير معروفة','Live quota unknown')}</small></div>}
    {s&&<div><small>{t('تجربة مشابهة واحدة للمعلومة فقط','One related sample for reference only')} · <bdi>{s.passed}/{s.total} · {s.ms} ms</bdi> · GitHub #{s.run}</small></div>}
  </div>
}
