import {useEffect,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import './connections.css'

type Hub={mode:'off'|'ask'|'auto';account:string;status?:string}
export type GithubService={read():Promise<Hub>;save(mode:Hub['mode']):Promise<Hub>}

export function Github({service,t}:{service:GithubService;t:Translate}){
 const [hub,set]=useState<Hub>()
 const [mode,choose]=useState<Hub['mode']>('auto')
 const [busy,work]=useState(false)
 const [problem,report]=useState('')
 useEffect(()=>{
   let active=true
   service.read().then(value=>{if(active){set(value);if(value.mode!=='off')choose(value.mode)}},()=>{if(active)report('load')})
   return ()=>{active=false}
 },[service])
 async function save(next:Hub['mode']){
   work(true);report('')
   try{
     const value=await service.save(next)
     set(value)
     if(value.status!=='ready')report(value.status??'failed')
   }catch{report('failed')}finally{work(false)}
 }
 const problems:Record<string,[string,string]>={
   missing:[t('أداة GitHub مش متسطبة على جهاز المكتب. سطّبها وجرّب تاني.','GitHub CLI is not installed on the Office host. Install it and try again.'),'winget install GitHub.cli'],
   'signed-out':[t('مفيش حساب GitHub مسجّل دخول على جهاز المكتب. سجّل دخول وجرّب تاني.','No GitHub account is signed in on the Office host. Sign in and try again.'),'gh auth login -s workflow'],
   scope:[t('الحساب ناقصه صلاحية إضافة فحص البناء. ضيفها وجرّب تاني.','The account cannot add the build check yet. Allow it and try again.'),'gh auth refresh -s repo,workflow']
 }
 const on=!!hub&&hub.mode!=='off'
 return <section className="connection" data-testid="github-settings" data-mode={hub?.mode} aria-labelledby="github-title">
   <div><h2 id="github-title">GitHub</h2>
   <p>{t('كل كود يخلص مراجعة يترفع لمستودع خاص باسم المشروع، ويتبني ويتجرّب هناك، والنتيجة ترجع للمنسق.','Reviewed code goes to a private repository for its project, is built and tested there, and the result returns to the orchestrator.')}</p></div>
   {on&&<p role="status">{t('مربوط بحساب','Connected to')} <strong><bdi>{hub.account}</bdi></strong></p>}
   <fieldset disabled={busy||!hub}><legend>{t('لما الكود يبقى جاهز','When code is ready')}</legend>
     {([['auto',t('ارفعه وابنيه تلقائي','Upload and build it automatically')],['ask',t('اسألني قبل كل رفع','Ask me before each upload')]] as [Hub['mode'],string][]).map(([key,text])=>
       <label key={key} className="connection-choice"><input type="radio" name="github-mode" data-testid={'github-'+key} checked={mode===key} onChange={()=>choose(key)}/>{text}</label>)}
   </fieldset>
   <div className="connection-row">
     <button type="button" className="primary" data-testid="github-save" disabled={busy||!hub||hub.mode===mode} onClick={()=>save(mode)}>{busy?t('بنتأكد من الحساب…','Checking the account…'):on?t('احفظ الاختيار','Save this choice'):t('اربط حساب GitHub','Connect GitHub')}</button>
     {on&&<button type="button" data-testid="github-off" disabled={busy} onClick={()=>save('off')}>{t('افصل الحساب','Disconnect')}</button>}
   </div>
   {problem&&<div role="alert" data-testid="github-problem"><p>{problems[problem]?.[0]??t('العملية فشلت. جرّب تاني.','That did not work. Try again.')}</p>{problems[problem]&&<code dir="ltr">{problems[problem][1]}</code>}</div>}
   <small>{t('بنستخدم تسجيل دخول GitHub CLI اللي على جهاز المكتب، ومبنحفظش أي مفتاح. الاختيار ده بيبقى المقترح في كل تفويض وتقدر تغيّره هناك. مفيش دمج أو نشر أو حذف. البناء بيستهلك من دقايق GitHub Actions بتاعة حسابك.','Uses the GitHub CLI sign-in on the Office host and stores no key. This becomes the suggested choice in each mandate, where you can change it. It never merges, deploys or deletes. Builds use your account’s GitHub Actions minutes.')}</small>
 </section>
}
