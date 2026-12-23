import './board.css'
import {useState,useEffect,useRef,type CSSProperties,type ReactNode} from 'react'
import {pending,phases,type Client,type Snapshot,type Task,type Phase,type Draft} from './client'
import {Icon} from './icons'
import {waitingKind} from '../next-step.mjs'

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
       <p><bdi>{project.brief}</bdi></p>
       <div className="board-progress">
         <span>{t('المهام المكتملة','Tasks done')} <bdi dir="ltr">{done} / {tasks.length}</bdi></span>
         <strong dir="ltr">{percent}%</strong>
         <progress value={percent} max="100" aria-label={t('نسبة الإنجاز','Progress')}/>
       </div>
     </div>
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
           return <button className="board-task" key={x.id} style={{'--move':'move-'+x.id} as CSSProperties} data-testid={'task-'+x.id} onClick={()=>open(x.id)}>
             <small dir="ltr">{x.id}</small>
             <strong dir="auto">{x.title}</strong>
             {!!deps.length&&<span className="needs">{t('متوقفة على','Needs')} <bdi>{deps.join(', ')}</bdi></span>}
             {x.reason&&<span className="needs" dir="auto">{reasonText(t,x.reason)}</span>}
             <Person data={data} id={x.owner}/>
           </button>
         })}
       </section>
     })}
   </div>}
 </div>
}
// The worker stores a folder name as the reason. Show its meaning instead.
function reasonText(t:Translate,reason:string){
 const kind=waitingKind(reason)
 return kind==='delivery'?t('تسليم جاهز. افتحه للمراجعة أو القبول.','Delivery ready. Open it to review or accept.'):
  kind==='reply'?t('رد محفوظ محتاج رأيك.','A saved reply needs your view.'):reason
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
 <p dir="auto">{task.reason?reasonText(t,task.reason):task.result}</p>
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
