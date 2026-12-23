import {useEffect,useState} from 'react'
import type {Client,Membership,Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import {Icon} from '../dashboard/icons'
import {Backdrop,Station} from '../employees/Studio'
import {PixelHead,photo} from '../employees/Photo'
import {role} from '../employees/Team'
import {Decisions} from '../Decisions'
import {advice} from '../step-copy'
import {summarize,type Report,type Step} from './summary.mjs'
import '../employees/studio.css'
import './home.css'
import World from '../world/World'

type Props={
  data:Snapshot;client:Client;t:Translate;busy:boolean;reviews:number
  visit:(owner:string,id?:string,manage?:boolean)=>void;meet:(id:string)=>void
  plan:()=>void;connect:()=>void;approvals:()=>void;board:(project:string)=>void
}
// Steps handled in the runs panel rather than in the task conversation.
const managed=['stale','limit','ciFailure','changes','review','sql','ci','owner','retry','saved','mandate']

const none:Record<string,Report>={}
export function Home({data,client,t,busy,reviews,visit,meet,plan,connect,approvals,board}:Props){
  const projects=data.projects.filter(p=>p.id!=='company'&&!p.archived)
  const [reports,load]=useState<Record<string,Report>>()
  const [failed,fail]=useState(false)
  const [linked,link]=useState<boolean>()
  const [tick,again]=useState(0)
  const ids=projects.map(p=>p.id).join()
  useEffect(()=>{
    let active=true
    let timer:number
    const service=client.worker
    if(!service){load({});return}
    Promise.allSettled(ids.split(',').filter(Boolean).map(async id=>[id,await service.status(id)] as const)).then(results=>{
      if(!active)return
      const rows=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[])
      load(Object.fromEntries(rows))
      fail(rows.length<results.length)
      if(rows.some(([,r])=>r.state==='running'||r.state==='stopping'||r.mandate?.state==='active'&&r.mandate.phase!=='owner'))timer=window.setTimeout(()=>again(n=>n+1),4000)
    })
    return ()=>{active=false;clearTimeout(timer)}
  },[client,ids,data.boardTag,tick])
  useEffect(()=>{
    let active=true
    client.providers?.(false).then(r=>{if(active)link(r.providers.some(p=>p.enabled))},()=>{})
    return ()=>{active=false}
  },[client])

  const [rooms,gather]=useState<Membership[]>([])
  const [off,suspend]=useState<string[]>([])
  useEffect(()=>{
    let active=true
    client.memberships?.().then(list=>{if(active)gather(list)},()=>{})
    return ()=>{active=false}
  },[client,data.boardTag,tick])
  useEffect(()=>{
    let active=true
    client.profiles?.list().then(list=>{if(active)suspend(list.profiles.filter(p=>p.active===false).map(p=>p.id))},()=>{})
    return ()=>{active=false}
  },[client])
  const hints=advice(t)
  const {steps,running,deliveries}=summarize(projects,data.tasks,reports??{})
  const label=(id:string)=>{const p=projects.find(x=>x.id===id);return p?.name||id}
  const person=(id:string)=>data.employees.find(e=>e.id===id)?.role??id
  const task=(step:Step)=>data.tasks.find(row=>row.id===step.id)
  const actions:Record<string,string>={
    preview:t('افتح المهمة وابدأ','Open and start'),owner:t('راجع التسليم','Review delivery'),
    review:t('جهّز المراجعة','Set up review'),retry:t('عاين إعادة المحاولة','Preview retry'),
    saved:t('راجع الرد','Review reply'),mandate:t('تابع المنسق','Follow the orchestrator'),active:t('كمّل المهمة','Continue task')
  }
  function openStep(step:Step){
    // A blocked task is unlocked by its prerequisite, so open that one.
    const row=data.tasks.find(x=>x.id===(step.dependency??step.id))
    if(row)visit(row.owner,row.id,managed.includes(step.action))
  }
  const head=steps[0]
  const lead=head&&task(head)
  const others=steps.slice(1)

  const office=<World data={data} reports={reports??none} rooms={rooms} off={off} linked={linked} t={t} visit={visit} meet={meet}
    open={place=>place==='board'?board(''):place==='planner'?plan():connect()} fallback={<Scene id={lead?.owner??'project-manager'} data={data}/>}/>

  if(!projects.length)return <div className="home">
    {office}
    <section className="home-lead">
      <div className="home-say">
        <h2>{t('أهلًا بيك. نبدأ أول مشروع؟','Welcome. Shall we start your first project?')}</h2>
        <p>{t('اكتب اللي عايز توصله، والفريق يقسمه لمهام تراجعها. مفيش حاجة بتتبعت لأي AI من غير موافقتك.','Describe the outcome. The team splits it into tasks for you to review. Nothing goes to an AI without your approval.')}</p>
        <button className="primary" data-testid="home-plan" disabled={busy} onClick={plan}><Icon name="plus"/>{t('اوصف مشروعك','Describe your project')}</button>
      </div>
    </section>
    <ol className="home-steps">
      <li data-done={!!linked}><strong>{t('وصّل AI','Connect an AI')}</strong>
        <p>{linked?t('فيه مزوّد مفعّل على الجهاز.','A provider is enabled on this host.'):t('التخطيط بيشتغل من غيره. هتحتاجه لما الموظفين يبدأوا يردوا.','Planning works without it. You need it when employees start replying.')}</p>
        {!linked&&<button data-testid="home-connect" onClick={connect}>{t('طريقة التوصيل','How to connect')}</button>}</li>
      <li><strong>{t('راجع الخطة','Review the plan')}</strong><p>{t('عدّل المهام والمسؤولين قبل الحفظ.','Adjust tasks and owners before saving.')}</p></li>
      <li><strong>{t('وافق على أول طلب','Approve the first request')}</strong><p>{t('شوف النص بالظبط قبل ما يتبعت.','See the exact text before it is sent.')}</p></li>
    </ol>
  </div>

  return <div className="home">
    {linked===false&&<div className="home-notice" data-testid="home-notice">
      <p>{t('مفيش AI متصل، فالموظفين مش هيقدروا يردوا. تقدر تخطط وتلصق ردود بنفسك.','No AI is connected, so employees cannot reply. You can still plan and paste replies.')}</p>
      <button data-testid="home-connect" onClick={connect}>{t('وصّل AI','Connect an AI')}</button>
    </div>}
    {office}
    <section className="home-lead" data-testid="home-lead" data-action={head?.action}>
      <div className="home-say" aria-busy={!reports}>
        {!reports?<p role="status">{t('بنجهّز آخر حالة…','Checking the latest state…')}</p>:
        head&&lead?<>
          <small><bdi>{person(lead.owner)}</bdi> · {role(lead.owner,t)} · <bdi>{label(head.project)}</bdi></small>
          <h2><bdi>{lead.title}</bdi></h2>
          <p>{hints[head.action]}{head.dependency&&<> · <bdi>{head.dependency}</bdi></>}</p>
          <button className="primary" data-testid="home-next" disabled={busy} onClick={()=>openStep(head)}>
            {head.dependency?t('افتح المهمة السابقة','Open the prerequisite'):actions[head.action]??t('افتح المهمة','Open task')}</button>
        </>:running.length?<><h2>{t('الفريق شغال دلوقتي','The team is working')}</h2>
          <p>{t('تقدر تقفل الصفحة. سيب المكتب شغّال على الجهاز.','You can close this page. Keep the office running on its host.')}</p></>:
        <><h2>{t('كل المهام خلصت','All tasks are done')}</h2>
          <p>{t('ابدأ مشروع جديد أو ضيف تكليف لمشروع موجود.','Start a new project or add an assignment to an existing one.')}</p>
          <button className="primary" disabled={busy} onClick={plan}><Icon name="plus"/>{t('مشروع جديد','New project')}</button></>}
      </div>
    </section>
    {failed&&<p role="alert" className="alert">{t('تعذّر تحميل حالة بعض المشاريع.','Some project states could not load.')}
      <button onClick={()=>again(n=>n+1)}>{t('حاول تاني','Retry')}</button></p>}
    {(others.length>0||running.length>0||reviews>0)&&<section className="home-list" data-testid="home-queue">
      <h2>{t('بعد كده','Up next')}</h2>
      <ul>
        {running.map(row=><li key={'run-'+row.project}><button onClick={()=>{const x=data.tasks.find(r=>r.id===row.id)??data.tasks.find(r=>r.project===row.project);if(x)visit(x.owner,x.id,true)}}>
          <span className="home-flag" data-kind="live">{t('شغال','Running')}</span><span><strong><bdi>{label(row.project)}</bdi></strong>
          <small><bdi>{row.id}</bdi> · {t('مهام في الدفعة','Tasks in batch')} {row.queued}</small></span><Icon name="next"/></button></li>)}
        {reviews>0&&<li><button data-testid="home-approvals" onClick={approvals}>
          <span className="home-flag" data-kind="wait">{t('محتاجك','Needs you')}</span><span><strong>{t('قرارات مستنية ردك','Decisions waiting for you')}</strong>
          <small>{reviews}</small></span><Icon name="next"/></button></li>}
        {others.map(step=><li key={step.project}><button disabled={busy} data-testid={'home-step-'+step.id} onClick={()=>openStep(step)}>
          <span className="home-flag" data-kind={step.attention?'wait':'ready'}>{step.attention?t('محتاجك','Needs you'):step.action==='mandate'?t('شغال','Running'):step.action==='active'?t('مفتوحة','Open'):step.action==='blocked'?t('متوقفة','Blocked'):t('جاهزة','Ready')}</span>
          <span><strong><bdi>{task(step)?.title}</bdi></strong><small><bdi>{label(step.project)}</bdi> · {hints[step.action]}</small></span><Icon name="next"/></button></li>)}
      </ul>
    </section>}
    <div className="home-pair">
      <section className="home-list"><h2>{t('مشاريعك','Your projects')}</h2><ul>
        {projects.map(p=>{
          const rows=data.tasks.filter(x=>x.project===p.id)
          const done=rows.filter(x=>x.status==='done').length
          return <li key={p.id}><button data-testid={'home-project-'+p.id} onClick={()=>board(p.id)}>
            <span><strong><bdi>{p.name||p.id}</bdi></strong>
              <progress max={rows.length||1} value={done} aria-label={t('المهام المكتملة','Tasks done')}/></span>
            <small dir="ltr">{done} / {rows.length}</small><Icon name="next"/></button></li>
        })}
      </ul></section>
      <section className="home-list"><h2>{t('آخر التسليمات','Latest deliveries')}</h2>
        {deliveries.length?<ul>{deliveries.map(d=><li key={d.project+d.id}><button data-testid={'home-delivery-'+d.id} onClick={()=>visit(data.tasks.find(r=>r.id===d.id)?.owner??d.owner,d.id,true)}>
          <span className="home-flag" data-kind={d.accepted?'done':'wait'}>{d.accepted?t('معتمد','Accepted'):t('للمراجعة','To review')}</span>
          <span><strong><bdi>{d.title}</bdi></strong><small><bdi>{person(d.owner)}</bdi> · {t('ملفات','Files')} {d.files}</small></span><Icon name="next"/></button></li>)}</ul>:
          <p>{t('ملفات الفريق هتظهر هنا بعد أول تشغيل.','Team files appear here after the first run.')}</p>}
      </section>
    </div>
    {client.worker&&<Decisions data={data} service={client.worker} t={t} visit={visit} busy={busy}/>}
  </div>
}

function Scene({id,data}:{id:string;data:Snapshot}){
  const picture=photo(id)
  return <div className="home-scene studio-space" aria-hidden="true">
    <Backdrop compact/>
    <Backdrop/>
    <span className="sprite"><Station portrait={!!picture} index={Math.max(0,data.employees.findIndex(e=>e.id===id))}/>{picture&&<PixelHead value={picture}/>}</span>
  </div>
}
