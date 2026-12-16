export function addPipelineWork({brief, ops, tasks, say, add, subject}) {
  const pipeline = /\bpipelines?\b|ci\s*\/\s*cd|بايب\s*لاين/i.test(brief)
  const rollback = /\broll[ -]?back\b|رجوع|تراجع|استعاد/i.test(brief)
  const iis = /\biis\b/i.test(brief)
  const delivery = pipeline || (ops && rollback)
  const recovery = rollback || iis || /deploy|نشر/i.test(brief)
  if (delivery) {
    const platform = /\bazure\s*devops\b/i.test(brief) ? 'Azure DevOps ' : /\bgithub\s*actions\b/i.test(brief) ? 'GitHub Actions ' : ''
    const stack = /(?:\.net\b|dotnet\b)/i.test(brief) ? '.NET ' : ''
    const target = iis ? 'IIS ' : ''
    if (tasks.length === 1) {
      tasks[0].title = say('Define the operator story and release scope','حدد احتياج مسؤول التشغيل ونطاق الإصدار') + ' · ' + subject
      tasks[0].acceptance = say('Identify the branch, runtime, success check and excluded environments. No live deployment.',
        'حدد الفرع ونسخة التشغيل ومقياس النجاح والبيئات المستبعدة. مفيش نشر فعلي.')
    }
    add('devops-engineer',say('Prepare ' + platform + 'Pipeline for ' + stack + 'build and tests','جهز ' + platform + 'Pipeline لبناء واختبار ' + stack.trim()).trim(),
      say('Rehearse locally. Failed tests must block publishing. Tie each versioned artifact to its commit.',
        'جرّب محليًا. فشل الاختبارات لازم يمنع نشر الـ Artifact. اربط رقم النسخة بالـ commit.'),
      say('Make builds reproducible','عشان نقدر نعيد البناء بنفس المدخلات'),tasks.map((_,i)=>i))
    if (recovery) {
      add('devops-engineer',say('Document ' + target + 'deployment and rollback','وثق خطة نشر ' + target + 'وخطوات الرجوع'),
        say('Name the previous and candidate artifacts, health check, rollback trigger and recovery steps. Do not deploy.',
          'حدد النسخة السابقة والمرشحة وفحص الصحة وشرط الرجوع وخطوات الاستعادة من غير نشر فعلي.'),
        say('Plan recovery before rehearsal','لتحديد طريقة الاستعادة قبل التجربة'),[tasks.length-1])
    }
  }
  return {delivery,recovery}
}

export function finishPipelinePlan({delivery,recovery},tasks,work,say) {
  if (delivery) {
    const qa = tasks.at(-2)
    const review = tasks.at(-1)
    qa.title = recovery ? say('Rehearse build failure and rollback','اختبر فشل البناء والرجوع للنسخة السابقة') : say('Verify build success and failure','اختبر نجاح البناء وفشله')
    qa.acceptance = recovery
      ? say('Record passing and failing tests, blocked publication and restored version with health check in simulation.',
        'سجل نجاح وفشل الاختبارات ومنع النشر عند الفشل، وحاكي استعادة النسخة السابقة وتأكد من رقمها وفحص الصحة.')
      : say('Record passing and failing runs. Verify failure prevents artifact publication.','سجل تشغيل ناجح وتشغيل فاشل وتأكد إن الفشل منع نشر النسخة.')
    review.acceptance = say('Independently match the commit, artifact and QA evidence. Record gaps before handoff.',
      'طابق بشكل مستقل الـ commit والنسخة وأدلة الاختبار وسجل أي نقص قبل التسليم.')
    review.after = [...work, tasks.length-2]
    return { tasks, questions:[
      say('Which branch and runtime version should the build use?','إيه الفرع وإصدار التشغيل المطلوب للبناء؟'),
      recovery ? say('What health check triggers rollback and which version is safe?','إيه فحص الصحة اللي يحدد الرجوع وإيه آخر نسخة سليمة؟')
        : say('Which tests must pass before publishing?','إيه الاختبارات المطلوبة قبل نشر النسخة؟')
    ] }
  }
}
