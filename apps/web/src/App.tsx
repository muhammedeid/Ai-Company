import {Providers,RoomDefault} from './Providers'
import {Projects} from './rooms/Projects'
import {useRuns,RunActivity} from './work/RunActivity'
import {Run} from './work/Run'
import {Planner} from './planner/Planner'
import {Decisions} from './Decisions'
import {useActivity} from './work/activity'
import {Thread} from './work/Thread'
import {Reviews} from './approvals/Reviews'
import {useState,useEffect,type ReactNode} from 'react'
import {connect,type Client,type Snapshot} from './dashboard/client'
import {Icon,Mark,Network} from './dashboard/icons'
import {Board,Intake,Detail,Modal,type Translate} from './dashboard/Projects'
import './dashboard/styles.css'
import './work/work.css'
import {Team} from './employees/Team'
import './shell.css'
import './scrollbars.css'

function useAction(t:Translate,signIn=false){
 const [busy,wait]=useState(false)
 const [error,fail]=useState('')
 async function run(action:()=>Promise<void>){
 if(busy)return
 fail('')
 wait(true)
 try{await action()}catch(e){fail(e instanceof Error?e.message:'network')}finally{wait(false)}
 }
 const messages:Record<string,string>={
 '400':t('راجع البيانات المدخلة.','Check the fields and try again.'),
 '401':t('رمز الدخول غير صحيح أو انتهت صلاحيته.','Invalid or expired access code.'),
 '403':signIn
   ? t('راجع رابط التشغيل. رمز الدخول صالح لمرة واحدة خلال ٥ دقائق. لو اتستخدم أو انتهى، أعد تشغيل المكتب بعد انتهاء المهام للحصول على رمز جديد.','Check the launcher URL. Pairing codes work once within 5 minutes. If yours was used or expired, restart Office when idle for a new code.')
   : t('افتح الرابط المحلي من المشغّل.','Open the local URL from the launcher.'),
 '409':t('راجع معرّف المشروع وحالة المهام وحد العمل المتزامن.','Conflict. Check project ID, task state and capacity.'),
 '412':t('البيانات اتغيّرت. حدّث وراجع قبل الحفظ.','Data changed. Refresh and review before saving.')}
 const feedback=(retry?:()=>void)=>busy?<p role="status">{t('جاري التحميل…','Loading…')}</p>:error?
 <div role="alert" className="alert" data-testid="error">
 {messages[error]??t('تعذّر الاتصال. راجع الحالة قبل إعادة المحاولة.','Connection failed. Check the latest state before retrying.')}
 {retry&&<button type="button" onClick={retry}><Icon name="refresh"/>{t('تحديث','Refresh')}</button>}</div>:null
 return {busy,run,feedback,clear:()=>fail('')}
}
type Session={client:Client;initial:Snapshot}
function preference(key:string) {
 try {return localStorage.getItem('office.display.'+key)} catch {return null}
}
export default function App(){
 const [ar,language]=useState(()=>preference('lang')!=='en')
 const [dark,theme]=useState(()=>preference('theme')==='dark')
 const [session,set]=useState<Session|null>()
 const t:Translate=(a,b)=>ar?a:b
 const {run,busy,feedback}=useAction(t,true)
 useEffect(()=>{
 document.documentElement.dir=ar?'rtl':'ltr'
 document.documentElement.lang=ar?'ar':'en'
 document.documentElement.dataset.theme=dark?'dark':'light'
 try {
   localStorage.setItem('office.display.lang',ar?'ar':'en')
   localStorage.setItem('office.display.theme',dark?'dark':'light')
 } catch { /* Appearance preferences are optional. */ }
 },[ar,dark])
 const controls=<div className="controls">
 <button data-testid="lang" lang={t('en','ar')} title={t('English','العربية')} onClick={()=>language(!ar)}>{t('EN','عربي')}</button>
 <button data-testid="theme" aria-label={dark?t('الوضع الفاتح','Light theme'):t('الوضع الداكن','Dark theme')} onClick={()=>theme(!dark)}><Icon name={dark?'sun':'moon'}/></button>
 </div>
 if(session)return <Workspace {...session} t={t} controls={controls} lock={()=>set(undefined)}/>
 return <main className="pair">
 <section className="welcome">
 <div className="brand"><Mark/>{t('مساحة العمل','Workspace')}</div>
 <Network/>
 <div className="welcome-copy"><h2>{t('من أول فكرة لحد التسليم','From first idea to delivery')}</h2>
 <p>{t('خطّط لمشروعك وتابع مهام الفريق من جهازك.','Plan projects and follow your team’s work on this device.')}</p></div>
 </section>
 <div className="signin">{controls}
 <form autoComplete="off" onSubmit={e=>{
 e.preventDefault()
 const field=e.currentTarget.elements.namedItem('code') as HTMLInputElement
 const code=field.value.trim()
 field.value=''
 run(async()=>{
 set(undefined)
 const client:Client=await connect(code,()=>set(current=>current?.client===client?null:current))
 set({client,initial:await client.read()})
 })
 }}>
 <span className="seal"><Icon name="lock"/></span>
 <h1>{t('دخول المالك','Owner sign-in')}</h1>
 {session===null&&<p role="alert" data-testid="session-expired">{t('انتهت الجلسة. سجّل الدخول برمز جديد وراجع آخر عملية قبل تكرارها.','Session expired. Sign in with a fresh code and check the last action before retrying.')}</p>}
 <p id="hint">{t('اكتب رمز الـ ٨ أرقام من نافذة التشغيل أو الصق مفتاح المالك.','Enter the 8-digit code from the launcher or paste your owner key.')}</p>
 <label>{t('رمز الدخول','Access code')}
 <input name="code" data-testid="code" type="password" dir="ltr" autoComplete="off" aria-describedby="hint" required maxLength={64} disabled={busy} placeholder="••••••••"/></label>
 <button className="primary" data-testid="unlock" disabled={busy}>{t('فتح مساحة العمل','Open workspace')}</button>
 {feedback()}
 </form>
 <small>{t('اتصال محلي فقط · بيانات الدخول مش بتتحفظ','Local connection only · Credentials are never saved')}</small>
 </div></main>
}

const pages=['board','planner','team','projects','approvals','settings'] as const
function Workspace({client,initial,controls,lock,t}:Session & {controls:ReactNode;lock:()=>void;t:Translate}){
 const {tracked,events,pending:running}=useRuns(client.runs)
 const [data,set]=useState(initial)
 const [roomDefault,setRoomDefault]=useState('')
 const [page,go]=useState<typeof pages[number]>('board')
 const [selected,select]=useState('')
 const [panel,show]=useState('')
 const [name,edit]=useState(initial.name)
 const [message,announce]=useState(false)
 const {busy,feedback,run,clear}=useAction(t)
 const [planning,planBusy]=useState(false)
 const [person,pickPerson]=useState('')
 const [room,pickRoom]=useState('')
 const active=data.projects.filter(p=>!p.archived)
 const visible={...data,projects:active,tasks:data.tasks.filter(row=>active.some(p=>p.id===row.project))}
 function visit(owner:string,id=''){
   const match=visible.tasks.find(row=>row.id===id)??visible.tasks.filter(row=>row.owner===owner&&row.status!=='done').reverse().sort((a,b)=>Number(b.status==='doing')-Number(a.status==='doing'))[0]
   pickPerson(owner);pickRoom(id)
   if(match)select(match.project)
   show('');go('projects');clear();announce(false)
 }
 const titles={projects:t('المشاريع والغرف','Projects & rooms'),planner:t('مكتب المدير','CEO Office'),board:t('لوحة المهام','Task board'),team:t('المكتب','Office'),approvals:t('الموافقات','Approvals'),settings:t('الإعدادات','Settings')}
 const compact={projects:t('الغرف','Rooms'),board:t('المهام','Board'),planner:t('المدير','CEO'),team:titles.team,approvals:t('الموافقات','Approvals'),settings:titles.settings}
 useEffect(()=>{window.scrollTo(0,0)},[page])
 useEffect(()=>{
   const dock=document.querySelector('.shell > aside nav')
   if(!dock || typeof ResizeObserver==='undefined')return
   const root=document.documentElement
   const observer=new ResizeObserver(()=>{
     root.style.setProperty('--dock-height',Math.ceil(dock.getBoundingClientRect().height)+'px')
   })
   observer.observe(dock)
   return ()=>{observer.disconnect();root.style.removeProperty('--dock-height')}
 },[])
 const create=t('مشروع جديد','New project')
 const task=data.tasks.find(x=>x.id===panel)
 function open(id:string){clear();announce(false);show(id)}
 // Keep external task transitions visible while the board or project is open.
 useEffect(()=>{
   if((page!=='projects'&&page!=='board')||panel||busy||planning)return
   let active=true
   let reading=false
   async function syncBoard(){
     if(!active||reading||document.hidden)return
     reading=true
     try{
       const next=await client.read()
       if(active&&next.boardTag!==data.boardTag)set(current=>current===data?next:current)
     }catch{
       // Keep the current snapshot. Manual refresh reports errors.
     }finally{reading=false}
   }
   void syncBoard()
   const timer=window.setInterval(syncBoard,15000)
   window.addEventListener('focus',syncBoard)
   document.addEventListener('visibilitychange',syncBoard)
   return ()=>{
     active=false
     window.clearInterval(timer)
     window.removeEventListener('focus',syncBoard)
     document.removeEventListener('visibilitychange',syncBoard)
   }
 },[client,page,panel,busy,planning,data])
 async function refresh(){
 const next=await client.read()
 set(next)
 if(task&&!next.tasks.some(x=>x.id===task.id))show('')
 }
 async function saved(project?:string){
 show('')
 if(project)select(project)
 await refresh()
 announce(true)
 }
 const work=useActivity(client.activity,data.boardTag,Boolean(task)||page==='approvals')
 const workProps={work,t,busy,refresh:()=>run(refresh)}
 const editor={client,data,busy:busy||work.sending||running,run,saved,t,open}
 const notice=feedback(()=>run(refresh))
 return <div className="shell">
 <a className="skip" href="#content">{t('انتقل للمحتوى','Skip to content')}</a>
 <aside>
 <div className="brand"><Mark/><div><bdi title={data.name}>{data.name}</bdi><small>{t('مساحة العمل','Workspace')}</small></div></div>
 <nav aria-label={t('التنقل الرئيسي','Main navigation')}>{pages.map(id=><button key={id} data-testid={id==='planner'?'nav-planner':id} disabled={busy||planning} aria-current={page===id?'page':undefined} onClick={()=>{
 if(id==='projects'){pickPerson('');pickRoom('')}
 go(id);clear();announce(false);edit(data.name)
 }}><Icon name={id}/><span className="full-label">{titles[id]}</span><span className="compact-label">{compact[id]}</span></button>)}</nav>
 <button className="lock" data-testid="lock" onClick={lock}><Icon name="lock"/>{t('قفل','Lock')}</button>
 </aside>
 <main id="content" tabIndex={-1}>
 <header className="top">
 <h1>{titles[page]}</h1>
 <button className="refresh" aria-label={t('تحديث','Refresh')} disabled={busy||planning} onClick={()=>{announce(false);run(refresh)}}><Icon name="refresh"/></button>
 {controls}
 {page==='board'&&<button className="office-link" data-testid="open-office" disabled={busy} onClick={()=>{clear();announce(false);go('team')}}><Icon name="team"/>{titles.team}</button>}
 {page==='board'&&<button className="primary" disabled={busy} data-testid="new-project" onClick={()=>open('new')}><Icon name="plus"/>{create}</button>}
 </header>
 {!panel&&notice}
 <div role="status">{message&&!busy&&t('تم الحفظ','Saved')}</div>
 {page==='board'&&<RunActivity events={events} t={t}/>}
 {page==='board'&&<Board {...editor} data={visible} selected={selected} select={select}/>}
 {page==='planner'&&client.worker&&<Decisions data={visible} service={client.worker} t={t} visit={visit} busy={busy||planning}/>}
 {page==='planner'&&<Planner t={t} client={client} busy={busy||planning} wait={planBusy}
   first={id=>{
     const first=data.tasks.find(row=>row.project===id&&row.status==='todo'&&!row.after.length)
     if(first)visit(first.owner,first.id)
   }}
   saved={project=>run(()=>saved(project))} board={()=>{announce(false);go('board')}}/>}
 {page==='projects'&&<RoomDefault.Provider value={roomDefault}><Projects key={person+'-'+room} data={data} client={client} t={t} initialPerson={person} initialRoom={room}
   selected={selected} select={select} refresh={refresh} open={open}/></RoomDefault.Provider>}
 {page==='team'&&<Team data={visible} visit={visit} t={t} service={client.profiles} refresh={()=>run(()=>saved())} disabled={busy}/>} 
 {page==='approvals'&&<Reviews {...workProps}/>} 
 {page==='settings'&&client.providers&&<Providers service={client.providers} t={t} value={roomDefault} select={setRoomDefault}/>}
 {page==='settings'&&<article className="company-settings"><form onSubmit={e=>{
 e.preventDefault()
 announce(false)
 run(async()=>{await client.rename(name.trim(),data.companyTag);await saved()})
 }}>
 <label>{t('اسم الشركة','Company name')}
 <input data-testid="company-name" dir="auto" required maxLength={80} value={name} disabled={busy} onChange={e=>{edit(e.target.value);announce(false)}}/>
 <small>{t('الاسم الحالي','Current name')} · <bdi>{data.name}</bdi></small></label>
 <button data-testid="rename" className="primary" disabled={busy||!name.trim()||name.trim()===data.name}>{t('حفظ الاسم','Save name')}</button>
 </form></article>}
 </main>
 {panel&&<Modal {...editor} label={task?.id??create}>
 {notice}
 {task?<><button type="button" className="office-link" data-testid="task-room" disabled={busy||running} onClick={()=>visit(task.owner,task.id)}><Icon name="projects"/>{t('افتح غرفة المهمة','Open task room')}</button><Detail key={task.id} {...editor} task={task}/>
 {task.status==='doing'&&tracked&&<Run key={'run-'+task.id} task={task} t={t} service={tracked}/>}
 <Thread {...workProps} busy={busy||running} taskId={task.id}/></>:<Intake {...editor}/>}
 </Modal>}
 </div>
}
