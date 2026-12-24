import {Providers,RoomDefault} from './Providers'
import {Projects} from './rooms/Projects'
import {useRuns,RunActivity} from './work/RunActivity'
import {Run} from './work/Run'
import {Planner} from './planner/Planner'
import {useActivity} from './work/activity'
import {Thread} from './work/Thread'
import {Reviews} from './approvals/Reviews'
import {useState,useEffect,type ReactNode} from 'react'
import {connect,type Client,type Snapshot} from './dashboard/client'
import {Icon,Mark} from './dashboard/icons'
import {Home} from './home/Home'
import {useBatchAlerts} from './home/useBatchAlerts'
import {AlertSetting,BatchAlerts,systemAlert} from './home/BatchAlerts'
import {Backup} from './settings/Backup'
import {Examples} from './settings/Examples'
import {LocalModels} from './settings/LocalModels'
import {Github} from './settings/Github'
import {Backdrop,Station} from './employees/Studio'
import {Board,Intake,Detail,Modal,type Translate} from './dashboard/Projects'
import './dashboard/styles.css'
import './work/work.css'
import {Team} from './employees/Team'
import './shell.css'
import './motion.css'
import {glide} from './motion'
import {waitingKind} from './next-step.mjs'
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
 locked:t('فيه عملية حفظ تانية شغالة. استنى ثانية وجرّب تاني.','Another save is in progress. Wait a second and retry.'),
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
 <div className="welcome-scene studio-space" aria-hidden="true"><Backdrop/><div>{[0,1,2].map(i=><span className="sprite" key={i}><Station index={i}/></span>)}</div></div>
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
 <p id="hint">{t('اكتب رمز الـ ٨ أرقام من نافذة التشغيل أو الصق مفتاح المالك.','Enter the 8-digit code from the launcher or paste your owner key.')} {t('محتاج رمز جديد؟ اضغط Enter في نافذة التشغيل.','Need a new code? Press Enter in the launcher window.')}</p>
 <label>{t('رمز الدخول','Access code')}
 <input name="code" data-testid="code" type="password" dir="ltr" autoComplete="off" aria-describedby="hint" required maxLength={64} disabled={busy} placeholder="••••••••"/></label>
 <button className="primary" data-testid="unlock" disabled={busy}>{t('فتح مساحة العمل','Open workspace')}</button>
 {feedback()}
 </form>
 <small>{t('اتصال محلي فقط · بيانات الدخول مش بتتحفظ','Local connection only · Credentials are never saved')}</small>
 </div></main>
}

type Page='home'|'board'|'planner'|'team'|'projects'|'approvals'|'settings'
// Four destinations. Board, rooms and approvals are views of the same projects.
const sections=['home','work','team','settings'] as const
const views=['board','projects','approvals'] as const
function Workspace({client,initial,controls,lock,t}:Session & {controls:ReactNode;lock:()=>void;t:Translate}){
 const {tracked,events,pending:running}=useRuns(client.runs)
 const [data,set]=useState(initial)
 const [roomDefault,setRoomDefault]=useState('')
 const [page,go]=useState<Page>('home')
 const [manage,expand]=useState(false)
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
 const projectName=(id:string)=>data.projects.find(p=>p.id===id)?.name||id
 const batches=useBatchAlerts(client.worker,active.filter(p=>p.id!=='company').map(p=>p.id),
   id=>systemAlert(projectName(id),t('الدفعة وقفت. راجع النتايج.','The batch ended. Results need review.')))
 function openRuns(project:string){
   batches.dismiss(project)
   const row=visible.tasks.find(x=>x.project===project&&x.status!=='done')??visible.tasks.find(x=>x.project===project)
   if(row){visit(row.owner,row.id,true);return}
   select(project);pickPerson('');pickRoom('');expand(true);show('');go('projects');clear();announce(false)
 }
 function visit(owner:string,id='',runs=false){
   const match=visible.tasks.find(row=>row.id===id)??visible.tasks.filter(row=>row.owner===owner&&row.status!=='done').reverse().sort((a,b)=>Number(b.status==='doing')-Number(a.status==='doing'))[0]
   pickPerson(owner);pickRoom(id);expand(runs)
   if(match)select(match.project)
   glide(()=>{show('');go('projects');clear();announce(false)})
 }
 const working=page==='board'||page==='projects'||page==='approvals'
 const titles={home:t('الرئيسية','Home'),work:t('المشاريع','Projects'),team:t('الفريق','Team'),settings:t('الإعدادات','Settings')}
 const tabs={board:t('المهام','Tasks'),projects:t('غرف العمل والتسليمات','Rooms & deliveries'),approvals:t('سجل القرارات','Decision log')}
 const title=working?titles.work:page==='planner'?t('مشروع جديد','New project'):titles[page]
 function leave(next:Page){
   if(next!=='team')pickPerson('')
   if(next==='projects'){pickPerson('');pickRoom('');expand(false)}
   glide(()=>{go(next);clear();announce(false);edit(data.name)})
 }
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
   if((page!=='projects'&&page!=='board'&&page!=='home')||panel||busy||planning)return
   let active=true
   let reading=false
   async function syncBoard(){
     if(!active||reading||document.hidden)return
     reading=true
     try{
       const next=await client.read()
       if(active&&next.boardTag!==data.boardTag)glide(()=>set(current=>current===data?next:current),page==='board',true)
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
 glide(()=>set(next),page==='board',true)
 if(task&&!next.tasks.some(x=>x.id===task.id))show('')
 }
 async function saved(project?:string){
 show('')
 if(project){select(project);if(panel==='new')go('board')}
 await refresh()
 announce(true)
 }
 const work=useActivity(client.activity,data.boardTag,Boolean(task)||page==='approvals'||page==='home')
 const decided=new Set(work.events.flatMap(e=>e.kind==='decision'?[e.review]:[]))
 const reviews=work.events.filter(e=>e.kind==='review'&&!decided.has(e.seq)&&e.expires>work.now&&e.revision===data.boardTag).length
 const workProps={work,t,busy,refresh:()=>run(refresh)}
 const editor={client,data,busy:busy||work.sending||running,run,saved,t,open}
 const notice=feedback(()=>run(refresh))
 return <div className="shell">
 <a className="skip" href="#content">{t('انتقل للمحتوى','Skip to content')}</a>
 <aside>
 <div className="brand"><Mark/><div><bdi title={data.name}>{data.name}</bdi><small>{t('مساحة العمل','Workspace')}</small></div></div>
 <nav aria-label={t('التنقل الرئيسي','Main navigation')}>{sections.map(id=>{
 const current=id==='work'?working||page==='planner':page===id
 return <button key={id} data-testid={id} disabled={busy||planning} aria-current={current?'page':undefined} onClick={()=>leave(id==='work'?'board':id)}>
 <Icon name={id==='work'?'projects':id}/><span>{titles[id]}</span></button>})}</nav>
 <button className="lock" data-testid="lock" onClick={lock}><Icon name="lock"/>{t('قفل','Lock')}</button>
 </aside>
 <main id="content" tabIndex={-1}>
 <header className="top">
 <h1>{title}</h1>
 <button className="refresh" aria-label={t('تحديث','Refresh')} disabled={busy||planning} onClick={()=>{announce(false);run(refresh)}}><Icon name="refresh"/></button>
 {controls}
 {(page==='home'||working)&&<button className={page==='home'?'office-link':'primary'} disabled={busy||planning} data-testid="nav-planner" onClick={()=>leave('planner')}><Icon name="plus"/>{create}</button>}
 </header>
 {working&&<nav className="views" aria-label={t('عرض المشاريع','Project views')}>{views.map(id=><button key={id} data-testid={id} disabled={busy} aria-current={page===id?'page':undefined} onClick={()=>leave(id)}>{tabs[id]}
 {id==='approvals'&&reviews>0&&<b>{reviews}</b>}</button>)}</nav>}
 {!panel&&notice}
 <BatchAlerts alerts={batches.alerts} name={projectName} t={t} busy={busy||planning} open={openRuns} dismiss={batches.dismiss}/>
 <div role="status">{message&&!busy&&t('تم الحفظ','Saved')}</div>
 {page==='board'&&<RunActivity events={events} t={t}/>}
 {page==='board'&&<Board {...editor} data={visible} selected={selected} select={select}/>}
 {page==='home'&&<Home data={visible} client={client} t={t} busy={busy} reviews={reviews} visit={visit} meet={id=>{pickPerson(id);leave('team')}}
   plan={()=>leave('planner')} connect={()=>leave('settings')} approvals={()=>leave('approvals')} board={id=>{if(id)select(id);leave('board')}}/>}
 {page==='planner'&&<Planner t={t} client={client} taken={data.projects.map(p=>p.id)} template={()=>open('new')} busy={busy||planning} wait={planBusy}
   first={id=>{
     const first=data.tasks.find(row=>row.project===id&&row.status==='todo'&&!row.after.length)
     if(first)visit(first.owner,first.id)
   }}
   saved={project=>run(()=>saved(project))} board={()=>leave('board')}/>}
 {page==='projects'&&<RoomDefault.Provider value={roomDefault}><Projects key={person+'-'+room+'-'+manage} manage={manage} connect={()=>leave('settings')} data={data} client={client} t={t} initialPerson={person} initialRoom={room}
   selected={selected} select={select} refresh={refresh} open={open} onBatch={batches.observe}/></RoomDefault.Provider>}
 {page==='team'&&<Team data={visible} first={person} visit={visit} t={t} service={client.profiles} refresh={()=>run(()=>saved())} disabled={busy}/>}
 {page==='approvals'&&<Reviews {...workProps}/>} 
 {page==='settings'&&client.providers&&<Providers service={client.providers} t={t} value={roomDefault} select={setRoomDefault}/>}
 {page==='settings'&&client.github&&<Github service={client.github} t={t}/>}
 {page==='settings'&&client.local&&<LocalModels service={client.local} t={t}/>}
 {page==='settings'&&client.examples&&<Examples service={client.examples} t={t}/>}
 {page==='settings'&&<div className="settings-grid"><div><article className="company-settings"><form onSubmit={e=>{
 e.preventDefault()
 announce(false)
 run(async()=>{await client.rename(name.trim(),data.companyTag);await saved()})
 }}>
 <label>{t('اسم الشركة','Company name')}
 <input data-testid="company-name" dir="auto" required maxLength={80} value={name} disabled={busy} onChange={e=>{edit(e.target.value);announce(false)}}/>
 <small>{t('الاسم الحالي','Current name')} · <bdi>{data.name}</bdi></small></label>
 <button data-testid="rename" className="primary" disabled={busy||!name.trim()||name.trim()===data.name}>{t('حفظ الاسم','Save name')}</button>
 </form></article>
 <AlertSetting t={t}/></div>
 {client.backup&&<Backup service={client.backup} t={t}/>}</div>}
 </main>
 {panel&&<Modal {...editor} label={task?.id??create}>
 {notice}
 {task?<><button type="button" className="office-link" data-testid="task-room" disabled={busy||running} onClick={()=>visit(task.owner,task.id,waitingKind(task.reason)==='delivery')}><Icon name="projects"/>{waitingKind(task.reason)==='delivery'?t('افتح التسليم','Open the delivery'):t('افتح غرفة المهمة','Open task room')}</button><Detail key={task.id} {...editor} task={task}/>
 {task.status==='doing'&&tracked&&<Run key={'run-'+task.id} task={task} t={t} service={tracked}/>}
 <Thread {...workProps} busy={busy||running} taskId={task.id}/></>:<Intake {...editor}/>}
 </Modal>}
 </div>
}
