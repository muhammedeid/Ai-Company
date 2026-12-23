import type {Translate} from './dashboard/Projects'
import './execution.css'

export type Execution={
  id:'claude-restricted'|'antigravity-plan'|'instinct-shared'|'local-model'|'local-reuse'
  mode:'text'|'reuse'
  transport:'cli'|'http'|'local'
  shared:boolean
  maxCalls:0|1
  commandAccess:false
  workspaceWrite:false
}

export function ExecutionNotice({id,t,batch=false}:{id:Execution['id'];t:Translate;batch?:boolean}){
  const labels={
    'claude-restricted':t('Claude Code · وضع مقيّد','Claude Code · Restricted'),
    'antigravity-plan':t('Antigravity · وضع التخطيط','Antigravity · Plan mode'),
    'instinct-shared':t('Instinct · بوت Telegram مشترك','Instinct · Shared Telegram bot'),
    'local-model':t('موديل من عندك · على جهاز المكتب','Your model · On the Office host'),
    'local-reuse':t('إعادة استخدام محلي','Local reuse')
  }
  const local=id==='local-reuse'
  return <div className="execution-notice" data-testid="execution-notice" data-harness={id}>
    <strong>{labels[id]}</strong>
    <span>{local?t('هيتحفظ الرد السابق من غير إرسال طلب جديد.','Saves the previous reply without a new request.'):
      batch?t('المزوّد بيرد بنص فقط. المكتب مسؤول عن حفظ الملفات حسب الموافقة.','Text response only. Office handles approved file writes.'):
      t('طلب نصي واحد. المزوّد مش مسموح له يشغّل أوامر أو يعدّل ملفات المشروع.','One text request. The provider is not granted command or project write access.')}</span>
  </div>
}
