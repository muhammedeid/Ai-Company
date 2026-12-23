import type {Translate} from './dashboard/Projects'
import {waitingKind} from './next-step.mjs'

export function advice(t:Translate):Record<string,string>{
  return {
    uncertain:t('راجع نتيجة الطلب قبل أي إعادة إرسال','Check the uncertain outcome before resending'),
    stale:t('راجع التغييرات في المهام السابقة','Inspect changed prerequisites'),
    limit:t('وصلت لحد المحاولات. راجع سبب الفشل','Retry limit reached. Inspect the failure'),
    ciFailure:t('راجع فشل البناء قبل طلب إصلاح','Inspect the failed CI check before requesting a fix'),
    changes:t('راجع التعديلات المطلوبة مع صاحب المهمة','Review requested changes with the task owner'),
    review:t('الشغل جاهز وناقصه مراجعة الفريق','The work is ready and needs a team review'),
    sql:t('راجع نتيجة اختبار قاعدة البيانات','Check database evidence'),
    ci:t('تحقق من نتيجة البناء للنسخة الحالية','Check CI for this revision'),
    owner:t('راجع الملفات قبل قرار القبول','Inspect files before deciding on acceptance'),
    inspect:t('راجع سجل المهمة قبل المتابعة','Inspect task history before continuing'),
    retry:t('عاين إعادة محاولة للمهمة دي فقط','Preview a retry for this task only'),
    saved:t('راجع الرد المحفوظ قبل إعادة استخدامه','Review the saved reply before reuse'),
    preview:t('عاين خطة التشغيل والتكلفة قبل البدء','Preview routing and call limits before starting'),
    mandate:t('المنسق شغال عليها. مش محتاج منك حاجة دلوقتي','The orchestrator is handling it. Nothing is needed from you now'),
    active:t('راجع تقدم المهمة الجارية','Check the task in progress'),
    blocked:t('راجع المهام السابقة غير المكتملة','Inspect unfinished prerequisites')
  }
}

// What one waiting task needs from the owner: a short state, the request and the button that starts it.
export function request(t:Translate,action:string|undefined,reason=''):{state:string;ask:string;button:string}{
  const open=t('افتح المهمة','Open the task')
  const rows:Record<string,[string,string,string]>={
    review:[t('محتاج مراجعة الفريق','Needs a team review'),t('الشغل خلص. شغّل المراجعة، وبعدها تقدر تقبله.','The work is ready. Start the team review, then you can accept it.'),t('جهّز المراجعة','Set up review')],
    owner:[t('محتاج موافقتك','Needs your approval'),t('مفيش مراجعة ناقصة. افتح الملفات وقرر تقبل التسليم ولا لأ.','No review is missing. Open the files and decide whether to accept.'),t('راجع واقبل','Review and accept')],
    changes:[t('محتاج تعديل','Needs changes'),t('مراجع طلب تعديل. اقرا السبب وشغّل التعديل.','A reviewer asked for changes. Read why and start the revision.'),t('شوف التعديل المطلوب','See the requested change')],
    mandate:[t('مع المنسق','With the orchestrator'),t('المنسق هيكمّلها لوحده ويرجعلك لو احتاج قرار.','The orchestrator continues it and returns if it needs a decision.'),open],
    saved:[t('محتاج رأيك في رد','Needs your view on a reply'),t('الموظف كتب رد محفوظ. اقراه وقرر تستخدمه ولا لأ.','A saved reply is ready. Read it and decide whether to use it.'),t('راجع الرد','Review the reply')],
    ci:[t('محتاج فحص البناء','Needs a build check'),t('تحقق من نتيجة البناء قبل القبول.','Check the build result before accepting.'),open],
    ciFailure:[t('البناء فشل','The build failed'),t('شوف سبب الفشل قبل ما تطلب إصلاح.','See why it failed before asking for a fix.'),open],
    sql:[t('محتاج اختبار قاعدة البيانات','Needs a database check'),t('القبول مقفول لحد ما اختبار قاعدة البيانات ينجح.','Accepting stays locked until the database check passes.'),open],
    blocked:[t('مستني مهمة قبله','Waiting for an earlier task'),t('خلّص المهمة اللي قبله الأول، وبعدها ارجعله.','Finish the earlier task first, then return to this one.'),open],
    stale:[t('محتاج تحديث','Needs an update'),t('مهمة قبلها اتغيرت. راجع التسليم من تاني.','An earlier task changed. Review this delivery again.'),open]
  }
  const kind=waitingKind(reason)
  // Without a report yet, the reason still says whether files or a reply wait.
  const known=rows[action??'']??(action?undefined:kind==='reply'?rows.saved:kind==='delivery'?
    [t('تسليم جاهز','Delivery ready'),t('افتح التسليم للمراجعة أو القبول.','Open the delivery to review or accept it.'),t('افتح التسليم','Open the delivery')]:undefined)
  const [state,ask,button]=known??[t('متوقف ومحتاجك','Stopped and needs you'),
    reason&&!kind?t('السبب: ','Reason: ')+reason:t('افتح المهمة وشوف سبب التوقف.','Open the task to see why it stopped.'),open]
  return {state,ask,button}
}
