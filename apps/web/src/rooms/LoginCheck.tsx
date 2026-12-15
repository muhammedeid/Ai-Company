import {useState} from 'react'
import type {Translate} from '../dashboard/Projects'

export type LoginStatus='disabled'|'missing'|'signed-in'|'signed-out'|'other-auth'|'unavailable'
type Props={t:Translate;check:()=>Promise<LoginStatus>;disabled:boolean;failed:boolean}

export function LoginCheck({t,check,disabled,failed}:Props){
  const [state,set]=useState<LoginStatus|'checking'|'idle'>('idle')
  const labels={
    idle:t('افحص تسجيل الدخول من غير إرسال رسالة أو ملفات.','Check the CLI login without sending messages or files.'),
    checking:t('جاري فحص تسجيل الدخول…','Checking sign-in…'),
    disabled:t('Claude مقفول. أوقف السيرفر وشغّله بالأمر ده.','Claude is off. Stop the server and restart with this command.'),
    missing:t('ملف Claude مش موجود في المسار المحدد. راجع مسار البرنامج الأصلي وأعد التشغيل.','Native executable missing or invalid. Verify its path and restart.'),
    'signed-out':t('سجّل دخولك من حساب Windows اللي بيشغّل المكتب، وبعدها افحص تاني.','Sign in as the same Windows user running the office, then check again.'),
    'other-auth':t('المكتب محتاج تسجيل دخول Claude.ai بالاشتراك. راجع نوع الحساب.','This office requires a Claude.ai subscription login. Check the sign-in method.'),
    'signed-in':t('تسجيل الدخول مؤكد. توافر الموديل وحدود الاشتراك بيتحددوا عند الإرسال.','Signed in. Model availability and usage limits are checked on send.'),
    unavailable:t('تعذّر الفحص. راجع إصدار Claude وتأكد إن الإصدار 2.1.248 أو أحدث.','Check failed. Verify Claude Code 2.1.248 or newer.')
  }
  const cmd={disabled:'npm run start:claude',missing:'where claude.exe',unavailable:'claude --version',
    'signed-out':'claude auth login','other-auth':'claude auth status',idle:'',checking:'','signed-in':''}[state]
  return <div className="login-check" data-state={state}>
    <div role="status" data-testid="login-status"><strong dir="ltr">Claude Code</strong>
      <span>{labels[state]}</span>
      {cmd&&<code dir="ltr">{cmd}</code>}
      {state==='missing'&&<span>{t('حدّد المسار الكامل في متغير','Set the full trusted path in')} <bdi>AI_COMPANY_CLAUDE_PATH</bdi></span>}
      {failed&&state==='signed-in'&&<span>{t('راجع الحصة المتاحة أو اختار موديل تاني.','Check your allowance or choose another model.')}</span>}
    </div>
    <button type="button" data-testid="check-login" disabled={disabled||state==='checking'}
      onClick={async()=>{set('checking');try{set(await check())}catch{set('unavailable')}}}>
      {t('فحص تسجيل الدخول','Check sign-in')}
    </button>
  </div>
}
