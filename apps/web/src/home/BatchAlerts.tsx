import {useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import './alerts.css'

const key='office.display.alerts'
const supported=()=>typeof window.Notification==='function'
function enabled(){
  try{return localStorage.getItem(key)==='on'}catch{return false}
}

// Only the project name and a fixed sentence leave the page.
export function systemAlert(project:string,body:string){
  if(!document.hidden||!enabled()||!supported()||Notification.permission!=='granted')return
  try{
    const note=new Notification(project,{body,tag:'office-batch:'+project})
    note.onclick=()=>{window.focus();note.close()}
  }catch{/* Some mobile browsers refuse this constructor. The in-app message remains. */}
}

type Props={alerts:string[];name:(id:string)=>string;t:Translate;busy:boolean;open:(id:string)=>void;dismiss:(id:string)=>void}
export function BatchAlerts({alerts,name,t,busy,open,dismiss}:Props){
  // The status node is nested so page-level toast styling does not frame the whole list.
  return <div><div className="batch-alerts" role="status">
    {alerts.map(id=><div key={id} className="batch-alert" data-testid="batch-ended" data-project={id}>
      <p><strong>{t('الدفعة مبقتش شغالة','Batch ended')} · <bdi>{name(id)}</bdi></strong> {t('النتايج محتاجة مراجعة.','Results need review.')}</p>
      <button type="button" className="primary" data-testid="batch-open" disabled={busy} onClick={()=>open(id)}>{t('افتح التشغيل','Open runs')}</button>
      <button type="button" data-testid="batch-dismiss" onClick={()=>dismiss(id)}>{t('إخفاء','Dismiss')}</button>
    </div>)}
  </div></div>
}

export function AlertSetting({t}:{t:Translate}){
  const [on,set]=useState(()=>enabled()&&supported()&&Notification.permission==='granted')
  const [refused,refuse]=useState(()=>supported()&&Notification.permission==='denied')
  const [unsaved,fail]=useState(false)
  async function change(next:boolean){
    fail(false)
    if(next){
      let answer:NotificationPermission='default'
      try{answer=await Notification.requestPermission()}catch{/* Treated as not granted. */}
      refuse(answer!=='granted')
      if(answer!=='granted')return
    }
    try{localStorage.setItem(key,next?'on':'off');set(next)}catch{fail(true)}
  }
  return <article className="company-settings alert-setting">
    <label><input type="checkbox" role="switch" data-testid="alerts-switch" checked={on} disabled={!supported()}
      onChange={e=>void change(e.target.checked)}/>{t('إشعار من الجهاز لما دفعة تقف','System notification when a batch ends')}</label>
    <small>{t('بيظهر بس والمكتب مفتوح في تبويب مش قدامك، وفيه اسم المشروع بس. لو قفلت التبويب مش هيوصلك حاجة.','Shown only while Office is open in a background tab, with the project name only. Nothing arrives after the tab is closed.')}</small>
    {!supported()?<p>{t('المتصفح ده مش بيدعم إشعارات الجهاز. الرسالة جوه المكتب شغالة عادي.','This browser has no system notifications. The message inside Office still appears.')}</p>:
      refused&&<p role="alert">{t('الإذن مش متاح. اسمح بالإشعارات من إعدادات الموقع في المتصفح وفعّل المفتاح تاني.','Permission was not granted. Allow notifications in the browser’s site settings, then turn this on again.')}</p>}
    {unsaved&&<p role="alert">{t('المتصفح منع حفظ الإعداد.','Browser storage unavailable.')}</p>}
  </article>
}
