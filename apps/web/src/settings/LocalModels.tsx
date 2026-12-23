import {useEffect,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import './connections.css'

export type FoundModel={model:string;cloud:boolean;size?:number}
export type LocalModel={kind:'ollama'|'compatible';port:number;model:string;cloud?:boolean}
export type LocalService={
 list():Promise<LocalModel[]>
 find(kind:string,port:number):Promise<FoundModel[]>
 add(kind:string,port:number,model:string):Promise<LocalModel[]>
 remove(model:string):Promise<LocalModel[]>
 test(model:string):Promise<{ms:number;reply:string}>
}
const ports={ollama:11434,compatible:1234}

export function LocalModels({service,t}:{service:LocalService;t:Translate}){
 const [models,set]=useState<LocalModel[]>([])
 const [kind,choose]=useState<'ollama'|'compatible'>('ollama')
 const [port,change]=useState(String(ports.ollama))
 const [found,show]=useState<FoundModel[]>()
 const [busy,work]=useState('')
 const [problem,report]=useState('')
 const [answers,answer]=useState<Record<string,string>>({})
 useEffect(()=>{
   let active=true
   service.list().then(rows=>{if(active)set(rows)},()=>{if(active)report('load')})
   return ()=>{active=false}
 },[service])
 async function run(name:string,action:()=>Promise<void>){
   work(name);report('')
   try{await action()}catch(error){report(name.split(':')[0]+(error instanceof Error?error.message:''))}
   finally{work('')}
 }
 const cloud=<small className="connection-cloud">{t('بيشتغل على سيرفرات Ollama، يعني الشغل بيخرج من جهازك.','Runs on Ollama’s servers, so the work leaves this computer.')}</small>
 const errors:Record<string,string>={
   load:t('تعذر تحميل القايمة. حدّث الصفحة.','Could not load the list. Refresh the page.'),
   find502:kind==='ollama'?t('مفيش رد من Ollama على المنفذ ده. افتح برنامج Ollama على جهاز المكتب وجرّب تاني.','Ollama did not answer on this port. Open Ollama on the Office host and try again.'):
     t('مفيش رد على المنفذ ده. شغّل السيرفر المحلي من البرنامج وجرّب تاني.','Nothing answered on this port. Start the local server in that program and try again.'),
   find400:t('اكتب رقم منفذ بين 1024 و65535، غير منافذ المكتب.','Enter a port between 1024 and 65535 that the Office does not use.'),
   add409:t('الموديل ده مضاف قبل كده، أو وصلت لأقصى عدد (12).','This model is already added, or you reached the limit of 12.'),
   test502:t('الموديل مردّش خلال 3 دقايق أو البرنامج مقفول. ممكن يكون أكبر من ذاكرة الجهاز.','The model did not answer within 3 minutes, or the program is closed. It may be too large for this computer.')
 }
 const added=(name:string)=>models.some(m=>m.model===name)
 return <section className="connection" data-testid="local-models" aria-labelledby="local-title">
   <div><h2 id="local-title">{t('موديلات من عندك','Your own models')}</h2>
   <p>{t('شغّل موديل زي DeepSeek على جهاز المكتب عن طريق Ollama أو LM Studio، من غير مفاتيح.','Run a model such as DeepSeek on the Office host through Ollama or LM Studio. No keys needed.')}</p></div>
   {models.length>0&&<ul className="connection-list">{models.map(m=><li key={m.model} data-testid={'local-'+m.model}>
     <div><strong><bdi>{m.model}</bdi></strong><small>{m.kind==='ollama'?'Ollama':t('متوافق مع OpenAI','OpenAI-compatible')} · <bdi>{m.port}</bdi></small>{m.cloud&&cloud}
       {answers[m.model]&&<small role="status" dir="auto">{answers[m.model]}</small>}</div>
     <div className="connection-row">
       <button type="button" disabled={!!busy} onClick={()=>run('test:'+m.model,async()=>{const r=await service.test(m.model);answer(a=>({...a,[m.model]:t('رد في ','Answered in ')+(r.ms/1000).toFixed(1)+t(' ثانية',' s')+(r.reply?': '+r.reply:'')}))})}>{busy==='test:'+m.model?t('مستني الرد…','Waiting…'):t('جرّبه','Try it')}</button>
       <button type="button" disabled={!!busy} onClick={()=>run('remove:'+m.model,async()=>set(await service.remove(m.model)))}>{t('شيله من المكتب','Remove from the Office')}</button>
     </div></li>)}</ul>}
   <form className="connection-row" onSubmit={e=>{e.preventDefault();show(undefined);void run('find',async()=>show(await service.find(kind,Number(port))))}}>
     <label>{t('البرنامج','Program')}<select data-testid="local-kind" value={kind} disabled={!!busy} onChange={e=>{const next=e.target.value as typeof kind;choose(next);change(String(ports[next]));show(undefined)}}>
       <option value="ollama">Ollama</option><option value="compatible">{t('LM Studio أو أي سيرفر متوافق مع OpenAI','LM Studio or any OpenAI-compatible server')}</option></select></label>
     <label>{t('المنفذ','Port')}<input data-testid="local-port" inputMode="numeric" dir="ltr" value={port} disabled={!!busy} onChange={e=>{change(e.target.value.replace(/\D/g,'').slice(0,5));show(undefined)}}/></label>
     <button className="primary" data-testid="local-find" disabled={!!busy||!port}>{busy==='find'?t('بندوّر…','Looking…'):t('دوّر على الموديلات','Find models')}</button>
   </form>
   {problem&&<p role="alert">{errors[problem]??t('العملية فشلت. جرّب تاني.','That did not work. Try again.')}</p>}
   {found&&(found.length?<ul className="connection-list" data-testid="local-found">{found.map(m=><li key={m.model}>
     <div><strong><bdi>{m.model}</bdi></strong>{m.size&&<small><bdi>{(m.size/1e9).toFixed(1)} GB</bdi></small>}{m.cloud&&cloud}</div>
     <button type="button" disabled={!!busy||added(m.model)} data-testid={'local-add-'+m.model} onClick={()=>run('add',async()=>set(await service.add(kind,Number(port),m.model)))}>{added(m.model)?t('مضاف','Added'):t('ضيفه','Add')}</button></li>)}</ul>:
     <p>{t('البرنامج شغال بس مفيهوش موديلات. نزّل موديل الأول، مثلًا:','The program is running but has no models. Download one first, for example:')} <code dir="ltr">ollama pull deepseek-r1:8b</code></p>)}
   <small>{t('بعد ما تضيفه هتلاقيه في غرف المهام، وفي الدفعات، وفي تفويض المنسق. الموديلات الصغيرة أضعف في الكود، فالمنسق بيستخدمها في المستندات والاختبارات بس، وبيراجعها Claude أو Antigravity.','Once added, it appears in task rooms, batches and the mandate. Small models are weaker at code, so the orchestrator uses them only for documents and tests, and Claude or Antigravity reviews that work.')}</small>
 </section>
}
