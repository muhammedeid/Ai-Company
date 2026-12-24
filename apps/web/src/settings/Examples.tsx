import {useEffect,useRef,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import type {Picture} from '../rooms/Pictures'
import './connections.css'
import './examples.css'

export type Example={id:string;name:string;note:string;at:number;pictures:Omit<Picture,'data'>[]}
export type ExampleShelf={limit:number;examples:Example[]}
export type ExampleService={
 list():Promise<ExampleShelf>
 pictures(id:string):Promise<Picture[]>
 add(name:string,note:string,files:{name:string;data:string}[]):Promise<ExampleShelf>
 remove(id:string):Promise<ExampleShelf>
}
const most=6*1024*1024
const wanted=/\.(html?|css|[cm]?js|svg|json|txt|png|jpe?g|webp)$/i
const read=(file:File)=>new Promise<string>((resolve,reject)=>{
 const reader=new FileReader()
 reader.onload=()=>resolve(String(reader.result).split(',')[1]??'')
 reader.onerror=()=>reject(Error('read'))
 reader.readAsDataURL(file)
})
const cover=(pictures:Picture[])=>pictures.find(p=>p.view!=='phone')??pictures[0]

function Card({entry,service,t,busy,remove}:{entry:Example;service:ExampleService;t:Translate;busy:boolean;remove:()=>void}){
 const [pictures,keep]=useState<Picture[]>()
 const [at,go]=useState<number>()
 const [sure,ask]=useState(false)
 useEffect(()=>{
   let alive=true
   service.pictures(entry.id).then(p=>{if(alive)keep(p)},()=>{if(alive)keep([])})
   return ()=>{alive=false}
 },[entry.id])
 const now=pictures?.length?at===undefined?cover(pictures):pictures[at]:undefined
 const place=now?pictures!.indexOf(now):0
 return <li className="example" data-testid={'example-'+entry.id}>
   <div className="example-frame">{now?<img src={now.data} alt={t('صورة ','Picture ')+(place+1)+t(' من ',' of ')+entry.name}/>:<span>{pictures?t('الصور مش موجودة','The pictures are missing'):t('بفتح الصور…','Opening…')}</span>}</div>
   <div className="example-text"><strong dir="auto">{entry.name}</strong>{entry.note&&<p dir="auto">{entry.note}</p>}</div>
   <div className="example-tools">
     {(pictures?.length??0)>1&&<span className="example-steps"><button type="button" disabled={place<1} onClick={()=>go(place-1)}>{t('اللي قبلها','Previous')}</button><bdi>{place+1} / {pictures!.length}</bdi>
       <button type="button" disabled={place>=pictures!.length-1} onClick={()=>go(place+1)}>{t('اللي بعدها','Next')}</button></span>}
     <button type="button" disabled={busy} data-testid={'example-remove-'+entry.id} onClick={()=>sure?remove():ask(true)}>{sure?t('متأكد؟ امسحه','Sure? Delete it'):t('امسحه','Delete')}</button>
   </div></li>
}

export function Examples({service,t}:{service:ExampleService;t:Translate}){
 const [shelf,set]=useState<ExampleShelf>()
 const [name,call]=useState('')
 const [note,say]=useState('')
 const [files,pick]=useState<File[]>([])
 const [busy,work]=useState('')
 const [problem,report]=useState('')
 const folder=useRef<HTMLInputElement>(null),images=useRef<HTMLInputElement>(null)
 useEffect(()=>{
   let alive=true
   service.list().then(s=>{if(alive)set(s)},()=>{if(alive)report('load')})
   return ()=>{alive=false}
 },[service])
 // React does not know this attribute, and without it the browser offers single files only.
 useEffect(()=>{folder.current?.setAttribute('webkitdirectory','')},[shelf])
 // One choice at a time, so the field that is not used goes back to empty.
 const choose=(list:FileList|null,other:typeof folder)=>{
   if(other.current)other.current.value=''
   // Pages and their code come first, so a folder with many pictures never loses them to the limit.
   const text=(f:File)=>/\.(html?|css|m?js|json|svg)$/i.test(f.name)?0:1
   const next=[...list??[]].filter(f=>wanted.test(f.name)).sort((a,b)=>text(a)-text(b)).slice(0,60)
   report(!list?.length?'':!next.length?'type':next.reduce((sum,f)=>sum+f.size,0)>most?'add413':'')
   pick(next)
 }
 async function run(kind:string,action:()=>Promise<ExampleShelf>){
   work(kind);report('')
   try{set(await action());return true}
   catch(error){report(kind+(error instanceof Error?error.message:''));return false}
   finally{work('')}
 }
 async function add(){
   if(await run('add',async()=>service.add(name.trim(),note.trim(),await Promise.all(files.map(async f=>({name:f.webkitRelativePath||f.name,data:await read(f)}))))))
   {
     call('');say('');pick([])
     for(const field of [folder,images])if(field.current)field.current.value=''
   }
 }
 const errors:Record<string,string>={
   load:t('تعذر تحميل القايمة. حدّث الصفحة.','Could not load the list. Refresh the page.'),
   type:t('اختار صور، أو فولدر موقع فيه ملف HTML.','Choose pictures, or the folder of a site with an HTML file.'),
   add400:t('الصفحة ما اتفتحتش أو الملفات مش مناسبة. لازم صور، أو فولدر فيه index.html، واسم من غير بيانات سرية.','The page did not open, or the files do not fit. Use pictures, or a folder with index.html, and a name without secrets.'),
   add409:t('الرف مليان. امسح واحد الأول.','The shelf is full. Delete one first.'),
   add413:t('الملفات أكبر من 6 ميجا. اختار أقل.','The files are larger than 6 MB. Choose fewer.'),
   add502:t('محتاجين Chrome أو Edge على جهاز المكتب عشان نصوّر الصفحة.','Chrome or Edge is needed on the Office host to photograph the page.')
 }
 const full=!!shelf&&shelf.examples.length>=shelf.limit
 return <section className="connection" data-testid="examples" aria-labelledby="examples-title">
   <div><h2 id="examples-title">{t('شغل عاجبك','Work you like')}</h2>
   <p>{t('احفظ هنا أي شغل عاجبك: صور موقع شفته، أو موقع كامل عندك. لما تطلب حاجة شبهه، المنسق بيختاره كمستوى مطلوب، والفريق بيعمل فكرة وتصميم مختلفين في نفس القوة.','Keep any work you like here: pictures of a site you saw, or a whole site of yours. When you ask for something similar, the orchestrator picks it as the level to reach, and the team makes a different idea and design that is just as strong.')}</p></div>
   {!!shelf?.examples.length&&<ul className="example-shelf">{shelf.examples.map(entry=><Card key={entry.id} {...{entry,service,t}} busy={!!busy} remove={()=>void run('remove',()=>service.remove(entry.id))}/>)}</ul>}
   {shelf&&!shelf.examples.length&&<p>{t('لسه مفيش حاجة. ضيف أول شغل عاجبك من تحت، أو من صور أي تسليم في المشاريع.','Nothing here yet. Add the first one below, or from the pictures of any delivery in Projects.')}</p>}
   {full?<p>{t('الرف مليان. امسح واحد عشان تضيف غيره.','The shelf is full. Delete one to add another.')}</p>:
   <form className="example-form" onSubmit={e=>{e.preventDefault();void add()}}>
     <label>{t('اسمه','Name')}<input data-testid="example-name" dir="auto" maxLength={60} value={name} disabled={!!busy} placeholder={t('بورتفوليو DevOps','DevOps portfolio')} onChange={e=>call(e.target.value)}/></label>
     <label>{t('إيه اللي عاجبك فيه؟ (اختياري)','What do you like about it? (optional)')}<input data-testid="example-note" dir="auto" maxLength={300} value={note} disabled={!!busy} placeholder={t('العنوان الكبير، ورسمة المنصة','The large headline and the platform drawing')} onChange={e=>say(e.target.value)}/></label>
     <label>{t('صور','Pictures')}<input ref={images} type="file" multiple accept="image/png,image/jpeg,image/webp" data-testid="example-images" disabled={!!busy} onChange={e=>choose(e.target.files,folder)}/></label>
     <label>{t('أو فولدر موقع','Or the folder of a site')}<input ref={folder} type="file" multiple data-testid="example-folder" disabled={!!busy} onChange={e=>choose(e.target.files,images)}/></label>
     <button className="primary" data-testid="example-add" disabled={!!busy||!name.trim()||!files.length||problem==='add413'}>{busy==='add'?t('بصوّر وبحفظ…','Taking pictures…'):files.length?t('احفظه (','Save it (')+files.length+t(' ملف)',files.length===1?' file)':' files)'):t('احفظه','Save it')}</button>
   </form>}
   {problem&&<p role="alert">{errors[problem]??t('العملية فشلت. جرّب تاني.','That did not work. Try again.')}</p>}
   <small>{t('الصور بتتحفظ على جهازك بس، والكود مبيتحفظش. الاسم والملاحظة بيروحوا للي بيخطط، والصور بيشوفها Claude لما تستخدم الشغل ده في مشروع، فمتحطش صور فيها بيانات سرية.','Pictures stay on this computer, and code is not kept. The name and note go to the planner, and Claude sees the pictures when a project uses this work, so leave out anything confidential.')}</small>
 </section>
}
