import {useState} from 'react'
import type {Translate} from '../dashboard/Projects'

export type LoginStatus='disabled'|'missing'|'signed-in'|'signed-out'|'other-auth'|'unavailable'|'timeout'|'launch-failed'|'unsupported-options'|'cli-error'|'invalid-response'
type Props={t:Translate;check:()=>Promise<LoginStatus>;disabled:boolean;failed:boolean}

export function LoginCheck({t,check,disabled,failed}:Props){
  const [state,set]=useState<LoginStatus|'checking'|'idle'|'connection'|'locked'|'busy'>('idle')
  const labels={
    idle:t('افحص تسجيل الدخول من غير إرسال رسالة أو ملفات.','Check the CLI login without sending messages or files.'),
    checking:t('جاري فحص تسجيل الدخول…','Checking sign-in…'),
    disabled:t('Claude مقفول. أوقف السيرفر وشغّله بالأمر ده.','Claude is off. Stop the server and restart with this command.'),
    missing:t('ملف Claude مش موجود في المسار المحدد. راجع مسار البرنامج الأصلي وأعد التشغيل.','Native executable missing or invalid. Verify its path and restart.'),
    'signed-out':t('سجّل دخولك من حساب Windows اللي بيشغّل المكتب، وبعدها افحص تاني.','Sign in as the same Windows user running the office, then check again.'),
    'other-auth':t('المكتب محتاج تسجيل دخول Claude.ai بالاشتراك. راجع نوع الحساب.','This office requires a Claude.ai subscription login. Check the sign-in method.'),
    'signed-in':t('تسجيل الدخول مؤكد. توافر الموديل وحدود الاشتراك بيتحددوا عند الإرسال.','Signed in. Model availability and usage limits are checked on send.'),
    timeout:t('Claude ما ردّش خلال ٢٠ ثانية. جرّب الفحص من CMD.','Claude timed out after 20 seconds. Run the CMD diagnostic.'),
    'launch-failed':t('تعذّر تشغيل البرنامج. راجع مسار claude.exe وصلاحياته.','Could not start Claude. Check the executable path and permissions.'),
    'unsupported-options':t('Claude رفض خيارات الفحص. راجع إصدار البرنامج اللي بيشغّله المكتب.','Claude rejected the sign-in flags. Check the version used by the office.'),
    'cli-error':t('برنامج Claude اشتغل لكن أمر الدخول فشل. راجع الحالة محليًا.','Claude started but its status command failed. Check locally.'),
    'invalid-response':t('نتيجة فحص الدخول غير مقروءة. راجع البرنامج المثبّت.','Unexpected sign-in response. Check the installed CLI.'),
    connection:t('تعذّر الوصول للفحص. تأكد إن السيرفر شغال.','Cannot reach the check. Verify the office server is running.'),
    locked:t('جلسة المكتب انتهت. افتح المكتب من جديد.','Office session expired. Pair again.'),
    busy:t('في طلب شغّال. جرّب بعد ما يخلص.','A request is running. Check again when it finishes.'),
    unavailable:t('تعذّر بدء فحص الدخول. شغّل التشخيص من CMD.','Could not start the sign-in check. Run diagnostics from CMD.')
  }
  const cmd={disabled:'npm run start:claude',missing:'where claude.exe',unavailable:'npm run check:claude',
    timeout:'npm run check:claude','launch-failed':'where claude.exe','unsupported-options':'npm run check:claude',
    'cli-error':'claude auth status','invalid-response':'npm run check:claude',connection:'',locked:'',busy:'',
    'signed-out':'claude auth login','other-auth':'claude auth status',idle:'',checking:'','signed-in':''}[state]
  return <div className="login-check" data-state={state}>
    <div role="status" data-testid="login-status"><strong dir="ltr">Claude Code</strong>
      <span>{labels[state]}</span>
      {cmd&&<code dir="ltr">{cmd}</code>}
      {state==='missing'&&<span>{t('حدّد المسار الكامل في متغير','Set the full trusted path in')} <bdi>AI_COMPANY_CLAUDE_PATH</bdi></span>}
      {failed&&state==='signed-in'&&<span>{t('راجع الحصة المتاحة أو اختار موديل تاني.','Check your allowance or choose another model.')}</span>}
    </div>
    <button type="button" data-testid="check-login" disabled={disabled||state==='checking'}
      onClick={async()=>{set('checking');try{set(await check())}catch(err){const code=err instanceof Error?err.message:'';set(code==='409'?'busy':code==='401'?'locked':'connection')}}}>
      {t('فحص تسجيل الدخول','Check sign-in')}
    </button>
  </div>
}
