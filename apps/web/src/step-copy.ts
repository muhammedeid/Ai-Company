import type {Translate} from './dashboard/Projects'

export function advice(t:Translate):Record<string,string>{
  return {
    uncertain:t('راجع نتيجة الطلب قبل أي إعادة إرسال','Check the uncertain outcome before resending'),
    stale:t('راجع التغييرات في المهام السابقة','Inspect changed prerequisites'),
    limit:t('وصلت لحد المحاولات. راجع سبب الفشل','Retry limit reached. Inspect the failure'),
    ciFailure:t('راجع فشل البناء قبل طلب إصلاح','Inspect the failed CI check before requesting a fix'),
    changes:t('راجع التعديلات المطلوبة مع صاحب المهمة','Review requested changes with the task owner'),
    review:t('راجع الموافقات الناقصة','Check outstanding reviewer votes'),
    sql:t('راجع نتيجة اختبار قاعدة البيانات','Check database evidence'),
    ci:t('تحقق من نتيجة البناء للنسخة الحالية','Check CI for this revision'),
    owner:t('راجع الملفات قبل قرار القبول','Inspect files before deciding on acceptance'),
    inspect:t('راجع سجل المهمة قبل المتابعة','Inspect task history before continuing'),
    retry:t('عاين إعادة محاولة للمهمة دي فقط','Preview a retry for this task only'),
    saved:t('راجع الرد المحفوظ قبل إعادة استخدامه','Review the saved reply before reuse'),
    preview:t('عاين خطة التشغيل والتكلفة قبل البدء','Preview routing and call limits before starting'),
    active:t('راجع تقدم المهمة الجارية','Check the task in progress'),
    blocked:t('راجع المهام السابقة غير المكتملة','Inspect unfinished prerequisites')
  }
}
