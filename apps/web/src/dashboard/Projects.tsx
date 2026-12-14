import './board.css'
import {useState,useEffect,useRef,type ReactNode} from 'react'
import {pending,phases,type Client,type Snapshot,type Task,type Phase,type Draft} from './client'
import {Icon} from './icons'

export type Translate=(a:string,b:string)=>string
type Data={t:Translate;data:Snapshot;open:(id:string)=>void}
type Editor=Data & {client:Client;busy:boolean;run:(fn:()=>Promise<void>)=>void;saved:(id?:string)=>Promise<void>}
function title(t:Translate,p:Phase){
 return {todo:t('للعمل','To do'),doing:t('قيد التنفيذ','In progress'),waiting:t('في الانتظار','Waiting'),done:t('مكتملة','Done')}[p]
}
export function Person({id,data}:{id:string;data:Snapshot}){
 const name=data.employees.find(e=>e.id===id)?.role||id
 return <span className="person"><span aria-hidden="true" className={'avatar tint'+id.length%4}>{name.split(/[ -]/).map(x=>x[0]).join('').slice(0,2).toUpperCase()}</span><bdi>{name}</bdi></span>
}
export function Modal({children,label,busy,open,t}:Data & {children:ReactNode;label:string;busy:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[])
 return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();if(!busy)open('')}}>
 <header><h2 id="dialog-title">{label}</h2><button aria-label={t('إغلاق','Close')} disabled={busy} onClick={()=>open('')}><Icon name="close"/></button></header>
 {children}</dialog>
}
type BoardProps=Data & {selected:string;select:(id:string)=>void}

function Tower({x,y,floors,roof}:{x:number;y:number;floors:number;roof:string}){
 const height=floors*11
 return <g transform={`translate(${x} ${y-height})`}>
   <path fill="#1a666b" d={`M-32 0L0 16v${height}l-32-16Z`}/>
   <path fill="#103942" d={`M32 0L0 16v${height}l32-16Z`}/>
   {Array.from({length:floors},(_,i)=><g key={i} transform={`translate(0 ${11*i})`}>
     <path d="M-32 0 0 16 32 0v3L0 19-32 3Z" fill={roof} opacity=".68"/>
     <path d="M-27 8l5 2.5m3 1.5 5 2.5m3 1.5 5 2.5M6 18l5-2.5m3-1.5 5-2.5" stroke={i%3?'#8aeed9':'#ffd98b'} strokeWidth="3"/>
   </g>)}
   <path fill={roof} d="M0-16 32 0 0 16-32 0Z"/>
   <path fill="#124c57" opacity=".42" d="M0-10 20 0 0 10-20 0Z"/>
   <path fill={roof} d="M-10-1 0-6 10-1 0 4Z"/>
 </g>
}

function Campus(){
 return <svg className="campus" viewBox="0 0 340 206" aria-hidden="true">
   <g fill="none" stroke="#71e2c8" opacity=".25">
     <path d="m2 117 168 84 168-84-168-84ZM4 81l240 120m90-120L94 201M62 18l270 135M278 18 8 153"/>
     <path strokeDasharray="3 5" d="M4 55 298 202M336 55 42 202"/>
   </g>
   <path d="M28 112v10l142 71 142-71v-10" fill="#0a2834"/>
   <path d="m28 112 142 71 142-71-142-71Z" fill="#16545b" stroke="#4eb6ab"/>
   <path d="m64 94 142 71m-72 0 142-71M99 147l142-71m-142 0 142 71" stroke="#63b7b0" fill="none" opacity=".72"/>
   <Tower x={170} y={87} floors={6} roof="#a5f8dc"/>
   <Tower x={99} y={122} floors={4} roof="#a7c6ff"/>
   <Tower x={241} y={122} floors={5} roof="#68ebcf"/>
   <Tower x={170} y={157} floors={3} roof="#ffdc9a"/>
   {[56,125,215,284].map(x=><g key={x} transform={`translate(${x} ${x===56||x===284?114:149})`}>
     <path d="M0 0v-13" stroke="#acf1c7" strokeWidth="2"/>
     <ellipse cy="-15" rx="6" ry="11" fill="#46cc9e"/>
     <ellipse cx="-2" cy="-18" rx="3" ry="7" fill="#a3f6bb"/>
   </g>)}
 </svg>
}

export function Board(props:BoardProps){
 const {data,t,selected}=props
 const project=data.projects.find(x=>x.id===selected)??data.projects[0]
 if(!project)return <p>{t('لسه مفيش مشاريع. ابدأ بمشروع جديد.','No projects yet. Start a new project.')}</p>
 return <ProjectBoard key={project.id} {...props} project={project}/>
}

function ProjectBoard({data,t,open,select,project}:BoardProps & {project:Snapshot['projects'][number]}){
 const [query,setQuery]=useState('')
 const [stage,setStage]=useState<Phase|'all'>('all')
 const tasks=data.tasks.filter(x=>x.project===project.id)
 const done=tasks.filter(x=>x.status==='done').length
 const percent=tasks.length?Math.round(100*done/tasks.length):0
 const term=query.trim().toLowerCase()
 const roles=new Map(data.employees.map(e=>[e.id,e.role]))
 const matches=tasks.filter(x=>(stage==='all'||stage===x.status)&&
   [x.id,x.title,x.owner,roles.get(x.owner)].some(value=>value?.toLowerCase().includes(term)))
 const search=t('ابحث عن مهمة أو مسؤول','Search tasks or owners')
 return <div className="project-board">
   <section className="board-hero">
     <div className="project-info">
       <label>{t('المشروع','Project')}
         <select dir="ltr" data-testid="project-filter" value={project.id} onChange={e=>select(e.target.value)}>
           {data.projects.map(p=><option key={p.id}>{p.id}</option>)}
         </select>
       </label>
       <p dir="auto">{project.brief}</p>
       <div className="board-progress">
         <span>{t('المهام المكتملة','Tasks done')} <bdi dir="ltr">{done} / {tasks.length}</bdi></span>
         <strong dir="ltr">{percent}%</strong>
         <progress value={percent} max="100" aria-label={t('نسبة الإنجاز','Progress')}/>
       </div>
     </div>
     <Campus/>
   </section>
   <div className="board-tools">
     <label>
       <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
         <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
       </svg>
       <input data-testid="query" type="search" dir="auto" aria-label={search} placeholder={search} value={query} onChange={e=>setQuery(e.target.value)}/>
     </label>
     <select data-testid="stage" aria-label={t('عرض حسب الحالة','Filter by status')} value={stage} onChange={e=>setStage(e.target.value as typeof stage)}>
       <option value="all">{t('كل الحالات','All statuses')}</option>
       {phases.map(p=><option key={p} value={p}>{title(t,p)}</option>)}
     </select>
     <small role="status">{t('عدد المهام','Tasks')} · {matches.length}</small>
   </div>
   {!matches.length&&(term||stage!=='all')?<div className="board-reset">
     <p>{t('مفيش مهام مطابقة','No matching tasks')}</p>
     <button onClick={()=>{setQuery('');setStage('all')}}>{t('عرض كل المهام','Show all tasks')}</button>
   </div>:<div className="board-columns">
     {phases.filter(p=>stage==='all'?(tasks.length>0&&done===tasks.length?p==='done':!term||matches.some(row=>row.status===p)):stage===p).map(p=>{
       const rows=matches.filter(x=>x.status===p)
       return <section key={p} className={'board-column '+p}>
         <h2><Icon name={p}/>{title(t,p)} <small>{rows.length}</small></h2>
         {!rows.length&&<p className="empty">{t('مفيش مهام هنا','No tasks here')}</p>}
         {rows.map(x=>{
           const deps=pending(x,tasks)
           return <button className="board-task" key={x.id} data-testid={'task-'+x.id} onClick={()=>open(x.id)}>
             <small dir="ltr">{x.id}</small>
             <strong dir="auto">{x.title}</strong>
             {!!deps.length&&<span className="needs">{t('متوقفة على','Needs')} <bdi>{deps.join(', ')}</bdi></span>}
             {x.reason&&<span className="needs" dir="auto">{x.reason}</span>}
             <Person data={data} id={x.owner}/>
           </button>
         })}
       </section>
     })}
   </div>}
 </div>
}
export function Intake({client,data,t,busy,run,saved}:Editor){
 const [draft,set]=useState<Draft>({project:'',template:'web',brief:''})
 const [preview,show]=useState<{plan:string;tag:string}>()
 const ready=preview&&preview.tag===data.boardTag
 function change(fields:Partial<Draft>){set({...draft,...fields});show(undefined)}
 return <form onSubmit={e=>{
 e.preventDefault()
 run(async()=>{
 if(!ready)return show({plan:await client.preview(draft),tag:data.boardTag})
 await client.create(draft,preview.tag)
 await saved(draft.project)
 })
 }}>
 <fieldset disabled={busy}>
 <label>{t('معرّف المشروع','Project ID')}
 <input dir="ltr" data-testid="project-id" required maxLength={48} placeholder="catalog" value={draft.project} onChange={e=>change({project:e.target.value})}/>
 <small>{t('ابدأ بحرف إنجليزي صغير. مسموح بأرقام وشرطة.','Start with a lowercase letter. Use lowercase letters, digits and hyphens.')}</small></label>
 <label>{t('نوع المشروع','Template')}
 <select data-testid="template" value={draft.template} onChange={e=>change({template:e.target.value})}>
 {['web','api','mobile','fullstack','devops'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label>{t('وصف مختصر','Brief')}<input data-testid="brief" required dir="auto" maxLength={600} value={draft.brief} onChange={e=>change({brief:e.target.value})}/></label>
 {ready&&<pre tabIndex={0} dir="ltr" data-testid="plan">{preview.plan}</pre>}</fieldset>
 <footer><button disabled={busy} className="primary" data-testid={ready?'create':'preview'}>{ready?t('إنشاء المشروع','Create project'):t('معاينة الخطة','Preview plan')}</button></footer>
 </form>
}
export function Detail({client,data,t,busy,run,saved,task,open}:Editor & {task:Task}){
 const [status,set]=useState<Phase>(task.status)
 const [note,edit]=useState('')
 const deps=pending(task,data.tasks)
 const allowed=(p:Phase)=>p==='doing'?!deps.length:p!=='done'||task.status==='doing'
 return <>
 <h3 dir="auto">{task.title}</h3>
 <Person id={task.owner} data={data}/> · {title(t,task.status)}
 {task.route&&<section data-testid="assignment-details">
 <strong>{t('اختيار المدير','Planned route')}</strong> · <bdi>{task.route} / {task.modelId||t('الافتراضي','default')}</bdi>
 <p dir="auto">{task.rationale}</p>
 <strong>{t('معيار القبول','Acceptance criteria')}</strong>
 <p dir="auto">{task.acceptance}</p>
 </section>}
 <p dir="auto">{task.reason||task.result}</p>
 {!!task.after.length&&<div className="deps">{t('مهام سابقة','Prerequisites')}
 {task.after.map(id=><button disabled={busy} key={id} onClick={()=>open(id)}><Icon name={deps.includes(id)?'waiting':'done'}/>{id}</button>)}</div>}
 {!!deps.length&&<p className="needs">{t('لازم تخلص الأول','Finish first')} <bdi>{deps.join(', ')}</bdi></p>}
 {task.status!=='done'&&<form onSubmit={e=>{
 e.preventDefault()
 run(async()=>{await client.update(task.id,status,note,data.boardTag);await saved()})
 }}>
 <fieldset disabled={busy}>
 <label>{t('الحالة','Status')}
 <select data-testid="status" value={status} onChange={e=>{set(e.target.value as Phase);edit('')}}>
 {phases.map(p=><option key={p} value={p} disabled={!allowed(p)}>{title(t,p)}</option>)}</select></label>
 {(status==='waiting'||status==='done')&&<label>{status==='waiting'?t('سبب الانتظار','Reason for waiting'):t('النتيجة ودليل الإنجاز','Result and evidence')}
 <input data-testid="note" required maxLength={status==='done'?350:220} value={note} onChange={e=>edit(e.target.value)}/></label>}
 </fieldset>
 <footer><button className="primary" data-testid="save-task" disabled={busy||!allowed(status)||status===task.status}>{t('حفظ الحالة','Save status')}</button></footer>
 </form>}
 </>
}
