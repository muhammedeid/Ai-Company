import {Worker} from './Worker'
import {useState,useEffect,useRef} from 'react'
import type {Client,Snapshot,Membership,Project} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import {Room} from './Room'
import {PlanReview} from './PlanReview'
import {Library} from './Library'
import './projects.css'

type Props={data:Snapshot; t:Translate; client:Client; selected:string; select:(id:string)=>void
  initialPerson:string; initialRoom:string; refresh:()=>Promise<void>;open:(id:string)=>void;manage?:boolean;connect?:()=>void;onBatch?:(project:string,state:string)=>void}
type Mode='rooms'|'create'|'edit'|'archive'|'assign'|'trash'
export function Projects({data,t,client,selected,select,initialPerson,initialRoom,refresh,open,manage,connect,onBatch}:Props){
 const [person,pick]=useState(initialPerson)
 const [roomId,enter]=useState(initialRoom)
 const [links,index]=useState<Membership[]>([])
 const [mode,setMode]=useState<Mode>('rooms')
 const [busy,wait]=useState(false)
 const [error,fail]=useState('')
 const [activity,track]=useState({project:'',task:'',actor:'',count:0,key:''})
 const [library,files]=useState(false)
 const lastRoom=useRef(new Map<string,string>())
 const list=useRef<HTMLDivElement>(null)
 const locate=useRef(!!initialPerson&&!initialRoom)
 const pane=useRef<HTMLElement>(null)
 // On a phone the room sits below the project controls. Take the owner to it.
 useEffect(()=>{
   if(!initialRoom||manage||!matchMedia('(max-width:760px)').matches)return
   const frame=requestAnimationFrame(()=>pane.current?.scrollIntoView({block:'start'}))
   return ()=>cancelAnimationFrame(frame)
 },[initialRoom,manage])
 const [clip,setClip]=useState({id:'',value:''})
 const active=data.projects.filter(p=>!p.archived)
 const project=active.find(p=>p.id===selected)??active[0]
 const has=(id:string)=>links.find(r=>r.id===id)?.participants.includes(person)
 const mine=data.tasks.filter(row=>!person||row.owner===person||has(row.id)).reverse()
 const tasks=mine.filter(row=>row.project===project?.id)
 const task=tasks.find(row=>row.id===roomId)??tasks.find(row=>row.status==='doing')??tasks.slice().reverse().find(row=>row.status==='todo'&&row.after.every(id=>data.tasks.some(x=>x.id===id&&x.status==='done')))??tasks.find(row=>row.status!=='done')??tasks[0]
 const snippet=clip.id===task?.id?clip.value:''
 function attach(value:string){setClip({id:task?.id??'',value})}
 const staff=data.employees.find(e=>e.id===person)
 const archived=data.projects.filter(p=>p.archived)
 function view(next:Mode){locate.current=false;fail('');setMode(next);files(false)}
 function changeProject(id:string){
   if(task)lastRoom.current.set(task.project,task.id)
   select(id);enter(lastRoom.current.get(id)??'');attach('');view('rooms')
 }
 useEffect(()=>{
   const box=list.current
   const selected=box?.querySelector('button[aria-pressed=true]')
   if(!box||!selected)return
   const reveal=()=>{
     const a=box.getBoundingClientRect(),b=selected.getBoundingClientRect()
     if(b.top<a.top||b.bottom>a.bottom)box.scrollTop+=b.top-a.top+(b.height-a.height)/2
     if(b.left<a.left||b.right>a.right)box.scrollLeft+=b.left-a.left+(b.width-a.width)/2
   }
   const resize=new ResizeObserver(reveal)
   resize.observe(box)
   reveal()
   return ()=>resize.disconnect()
 },[task?.id,tasks.length,mode,person])
 useEffect(()=>{
   let current=true
   client.memberships?.().then(rows=>{if(!current)return
     index(rows)
     if(!locate.current||person!==initialPerson||mode!=='rooms')return
     locate.current=false
     const related=data.tasks.filter(row=>row.status!=='done'&&active.some(p=>p.id===row.project)&&
       (row.owner===person||rows.some(r=>r.id===row.id&&r.participants.includes(person)))).reverse()
     const best=related.find(row=>rows.some(r=>r.id===row.id&&r.lead===person))??
       related.find(row=>row.status==='doing')??related[0]
     if(best){select(best.project);enter(best.id)}},()=>{if(current)fail('index')})
   return ()=>{current=false}
 },[client,data,mode,roomId,activity.key])
 async function update(id:string,body:Record<string,string|string[]>){
   if(busy||!client.manage)return
   wait(true);fail('')
   try{
     const result=await client.manage(id,body,data.boardTag)
     await refresh()
     if(body.action==='archive')changeProject(active.find(p=>p.id!==id)?.id??'')
     else if(body.action==='assign'){pick(String(body.owner));enter(result.id);attach('');view('rooms')}
     else {changeProject(id);if(body.action==='create')view('assign')}
   }catch(e){fail(e instanceof Error?e.message:'network')}
   finally{wait(false)}
 }
 const label=(p:Project)=>p.name||p.id
 const topics=[...new Set(data.tasks.filter(x=>x.project===project?.id).flatMap(x=>x.topics??[]))]
 return <div className="hub">
   <div className="hub-head">
     <label>{t('المشروع','Project')}
       <select data-testid="workspace-list" value={project?.id??''} disabled={busy} onChange={e=>changeProject(e.target.value)}>
         {active.map(p=><option value={p.id} key={p.id}>{label(p)} · {mine.filter(x=>x.project===p.id).length}</option>)}
       </select>
     </label>
     <div className="hub-tools">
       {project&&project.id!=='company'&&mode==='rooms'&&client.reviewPlan&&<PlanReview key={project.id} id={project.id} tag={data.boardTag} t={t} review={client.reviewPlan} refresh={refresh}/>}
       {project&&<button disabled={busy} data-testid="workspace-edit" onClick={()=>view('edit')}>{t('تعديل','Edit')}</button>}
       <details className="hub-more"><summary>{t('المزيد','More')}</summary><div>
         <button disabled={busy} data-testid="workspace-new" onClick={()=>view('create')}>{t('مشروع فاضي من غير خطة','Empty project without a plan')}</button>
         {!!archived.length&&<button data-testid="workspace-trash" disabled={busy} onClick={()=>view('trash')}>{t('المحذوفات','Trash')} ({archived.length})</button>}
       </div></details>
     </div>
   </div>
   {error&&<div role="alert" className="alert">{error==='412'?t('اللوحة اتغيّرت. حدّث قبل المحاولة.','Board changed. Refresh before retrying.'):error==='409'?t('راجع المعرّف والموظف والمهام قيد التنفيذ.','Check project ID, employee and running tasks.'):t('تعذّر تأكيد العملية. راجع البيانات وحدّث الصفحة من زر التحديث.','Could not confirm. Check the details and use Refresh.')}</div>}
   {mode!=='rooms'?<article>
     <div className="hub-tools"><h2>{mode==='assign'?t('مهمة جديدة','New assignment'):mode==='create'?t('مشروع جديد','New project'):mode==='trash'?t('استرجاع مشروع','Restore project'):label(project)}</h2>
       <button disabled={busy} onClick={()=>view('rooms')}>{t('رجوع','Back')}</button></div>
     {mode==='trash'?archived.map(p=><div className="hub-tools" key={p.id}><bdi>{label(p)}</bdi>
       <button disabled={busy} data-testid={'restore-'+p.id} onClick={()=>update(p.id,{action:'restore'})}>{t('استرجاع','Restore')}</button></div>)
     :mode==='archive'?<>
       <p>{t('المشروع هيختفي من اللوحة. تقدر تسترجع الملفات والغرف من المحذوفات. أوقف المهام الجارية الأول.','Hide this project from the board. Rooms and references are retained for restore. Pause active tasks first.')}</p>
       <button className="danger" data-testid="workspace-confirm" disabled={busy} onClick={()=>update(project.id,{action:'archive'})}>{t('نقل للمحذوفات','Move to trash')}</button></>
     :<form key={mode+project?.id} onSubmit={e=>{
       e.preventDefault()
       const d=new FormData(e.currentTarget)
       const get=(k:string)=>String(d.get(k)??'').trim()
       if(mode==='assign')void update(project.id,{action:mode,title:get('title'),owner:get('owner')})
       else void update(mode==='create'?get('id'):project.id,{action:mode,name:get('name'),brief:get('brief'),repo:get('repo'),...(mode==='edit'&&project.decisions?{decisions:get('decisions').split('\n').map(line=>line.trim()).filter(Boolean)}:{})})
     }}>
       <fieldset disabled={busy}>
       {mode==='assign'?<>
         <label>{t('الموظف','Employee')}<select name="owner" data-testid="workspace-owner" defaultValue={person||'devops-engineer'}>
           {data.employees.map(e=><option key={e.id} value={e.id}>{e.role} · {e.id}</option>)}
         </select></label>
         <label>{t('التكليف','Assignment')}<input data-testid="workspace-title" name="title" dir="auto" maxLength={220} required/></label></>:<>
         {mode==='create'&&<label>{t('معرّف بالإنجليزي','Project ID')}<input name="id" dir="ltr" data-testid="workspace-id" required pattern={'[a-z][a-z0-9\\x2d]{0,47}'} placeholder="ops-monitor"/></label>}
         <label>{t('اسم المشروع','Project name')}<input name="name" data-testid="workspace-name" dir="auto" required maxLength={80} defaultValue={mode==='edit'?label(project):''}/></label>
         <label>{t('ملخص ثابت للفريق','Shared project brief')}<input name="brief" data-testid="workspace-brief" dir="auto" required maxLength={600} defaultValue={mode==='edit'?project.brief:''}/></label>
         {mode==='edit'&&project.decisions&&<label>{t('قرارات التخطيط، كل قرار في سطر','Planning decisions, one per line')}<textarea name="decisions" rows={6} data-testid="workspace-decisions-edit" dir="auto" maxLength={4200} defaultValue={project.decisions.join('\n')}/></label>}
         <label>{t('رابط المستودع بدون مفاتيح','Repository URL without credentials')}<input type="url" name="repo" data-testid="workspace-repo" dir="ltr" maxLength={500} defaultValue={mode==='edit'?project.repo??'':''}/></label>
       </>}
       <div className="hub-tools">
         <button className="primary" data-testid="workspace-save">{mode==='assign'?t('إسناد وفتح الغرفة','Assign and open room'):t('حفظ','Save')}</button>
         {mode==='edit'&&project.id!=='company'&&<button type="button" className="danger" data-testid="workspace-delete" onClick={()=>view('archive')}>{t('حذف المشروع','Delete project')}</button>}
       </div>
       </fieldset>
     </form>}
   </article>:project&&<>
     <div className="hub-context">
       <div><h2><bdi>{label(project)}</bdi></h2><p><bdi>{project.brief}</bdi></p>
         {project.decisions&&<details className="hub-decisions" data-testid="workspace-decisions"><summary>{t('قرارات التخطيط','Planning decisions')}</summary><ul>{project.decisions.map((d,i)=><li dir="auto" key={i}>{d}</li>)}</ul></details>}
         {!!topics.length&&<small data-testid="workspace-topics">{t('كلام المشروع بيعرضه بس، زي ما قررت مع الخطة: ','Only shown by this product, as you decided with the plan: ')}{topics.map((x,i)=><span key={x}>{i>0&&t('، ',', ')}<bdi>{x}</bdi></span>)}. {t('لو غيّرت وصف المشروع، القرار ده بيتلغي.','Changing the project brief cancels this.')}</small>}
         {project.repo&&/^https?:\/\//i.test(project.repo)&&<a href={project.repo} target="_blank" rel="noopener noreferrer" dir="ltr">{project.repo}</a>}</div>
       <div className="hub-tools"><button data-testid="workspace-library" onClick={()=>files(!library)}>{library?t('إغلاق الملفات','Close files'):t('ملفات المشروع','Project files')}</button>
       <button data-testid="workspace-assign" onClick={()=>view('assign')}>{t('+ تكليف','+ Assign task')}</button></div>
     </div>
     {project.id!=='company'&&client.worker&&<Worker open={manage} delivery={initialRoom} onState={onBatch} onActivity={track} library={library} key={project.id} id={project.id} service={client.worker} t={t} data={data} refresh={refresh}/>}
     {library&&<Library teamCount={activity.project===project.id?activity.count:0} key={project.id} project={project.id} t={t} attach={value=>{attach(value);files(false)}}/>}
     <div className="hub-layout">
       <section className="hub-list">
         <label>{t('غرف المهام','Task rooms')} · {tasks.length}
           <select data-testid="workspace-staff" value={person} onChange={e=>{locate.current=false;pick(e.target.value);enter('');attach('')}}>
             <option value="">{t('كل الموظفين','Everyone')}</option>
             {data.employees.map(e=><option value={e.id} key={e.id}>{e.role} · {e.id}</option>)}
           </select>
         </label>
         <div ref={list}>{tasks.map(row=><button key={row.id} data-testid={'join-'+row.id} aria-pressed={task?.id===row.id}
           onClick={()=>{locate.current=false;enter(row.id);attach('')}}><small><bdi dir="ltr">{row.id}</bdi><span data-state={row.status}>{({todo:t('للتنفيذ','To do'),doing:t('قيد التنفيذ','In progress'),done:t('تمت','Done'),waiting:t('انتظار','Waiting')} as Record<string,string>)[row.status]??row.status}</span></small><bdi title={row.title}>{row.title}</bdi></button>)}</div>
       </section>
       {task&&client.rooms?<section className="hub-room" ref={pane}>
         <div className="hub-tools"><span><bdi>{task.id}</bdi> · <bdi>{task.title}</bdi></span><button onClick={()=>open(task.id)}>{t('التفاصيل','Details')}</button></div>
         {snippet&&<details><summary>{t('مرجع مرفق','Attached reference')} · {snippet.length}</summary><pre>{snippet}</pre><button onClick={()=>attach('')}>{t('إزالة','Detach')}</button></details>}
         <Room connect={connect} pin={()=>{locate.current=false;enter(task.id)}} activity={activity.project===project.id?activity:undefined} refresh={async()=>{enter(task.id);await refresh()}} task={task} t={t} data={data} service={client.rooms} reference={snippet}/>
       </section>:<article><h3>{staff?.role??label(project)}</h3><p>{t('مفيش غرف هنا. اختار مشروع تاني أو ابدأ بتكليف.','No rooms here. Select another project or assign a task.')}</p><button className="primary" onClick={()=>view('assign')}>{t('تكليف جديد','Assign task')}</button></article>}
     </div>
   </>}
 </div>
}
