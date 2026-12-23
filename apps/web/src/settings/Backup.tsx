import {useState,type ChangeEvent} from 'react'
import type {Translate} from '../dashboard/Projects'
import './backup.css'

export type BackupSummary={createdAt:string;files:number;bytes:number;projects:number;tasks:number}
export type BackupService={
 download():Promise<{file:Blob;skipped:number}>
 verify(file:File):Promise<BackupSummary>
}
// Matches the server's verify body limit. Larger files are checked with the CLI.
const uploadLimit=92*1024*1024
const saved='office.backup.downloaded'
function lastDownload(){
 try {return localStorage.getItem(saved)??''} catch {return ''}
}
type Result={kind:'ok';summary:BackupSummary}|{kind:'saved';skipped:number}|{kind:'error';reason:string;checking:boolean}

export function Backup({service,t}:{service:BackupService;t:Translate}){
 const [busy,work]=useState('')
 const [result,show]=useState<Result>()
 const [last,remember]=useState(lastDownload)
 const date=(value:string)=>{
   const time=new Date(value)
   return Number.isNaN(time.getTime())?value:time.toLocaleString(t('ar-EG','en-GB'),{dateStyle:'medium',timeStyle:'short'})
 }
 async function download(){
   work('download');show(undefined)
   try{
     const {file,skipped}=await service.download()
     const now=new Date().toISOString()
     const link=document.createElement('a')
     link.href=URL.createObjectURL(file)
     link.download='office-backup-'+now.slice(0,10)+'.json'
     link.click()
     setTimeout(()=>URL.revokeObjectURL(link.href),30000)
     try{localStorage.setItem(saved,now)}catch{ /* The date is only a reminder. */ }
     remember(now)
     show({kind:'saved',skipped})
   }catch(error){show({kind:'error',reason:error instanceof Error?error.message:'',checking:false})}
   finally{work('')}
 }
 async function verify(event:ChangeEvent<HTMLInputElement>){
   const input=event.currentTarget
   const file=input.files?.[0]
   input.value=''
   if(!file)return
   work('verify');show(undefined)
   try{
     if(file.size>uploadLimit)throw Error('413')
     show({kind:'ok',summary:await service.verify(file)})
   }catch(error){show({kind:'error',reason:error instanceof Error?error.message:'',checking:true})}
   finally{work('')}
 }
 function problem(reason:string,checking:boolean){
   if(reason==='413')return t('البيانات أكبر من حد الشاشة (2000 ملف أو 64 ميجا). استخدم سطر الأوامر على جهاز المكتب:','This is larger than the screen limit (2,000 files or 64 MiB). Use the command line on the office computer:')
   if(reason==='locked')return t('فيه حفظ تاني شغال. جرّب كمان لحظة.','Another save is in progress. Try again in a moment.')
   if(reason==='409')return t('مينفعش تعمل نسخة دلوقتي. لو فيه دفعة شغالة استنى تخلص أو وقّفها. لو مفيش، شغّل أمر create تحت عشان تعرف السبب.','A backup cannot be made right now. If a batch is running, wait or stop it. Otherwise run the create command below to see why.')
   if(checking&&reason==='400')return t('الملف ده مش نسخة احتياطية سليمة. ممكن يكون ناقص أو متعدّل.','This file is not a valid backup. It may be incomplete or changed.')
   return t('العملية فشلت. اتأكد إن المكتب شغال وجرّب تاني.','The request failed. Check that the office is running and try again.')
 }
 return <article className="backup" aria-labelledby="backup-title" aria-busy={!!busy}>
 <h2 id="backup-title">{t('النسخة الاحتياطية','Backup')}</h2>
 <p>{t('ملف واحد فيه المهام والغرف والمحادثات وتعديلات الموظفين وملفات المشاريع.','One file with tasks, rooms, chats, employee changes and project files.')}</p>
 <p className="backup-warning">{t('تنبيه: الملف فيه المحادثات الخاصة كنص عادي من غير تشفير. احفظه في مكان أمين ومتبعتوش لحد.','Warning: the file holds private conversations as plain, unencrypted text. Keep it somewhere safe and do not share it.')}</p>
 <p className="backup-note">{t('مش بيشمل صور الموظفين وإعدادات العرض المحفوظة في المتصفح، ولا تسجيل الدخول لمزوّدي الذكاء الاصطناعي.','It does not include employee pictures and display settings stored in this browser, or AI provider logins.')}</p>
 <div className="backup-actions">
 <button type="button" className="primary" data-testid="backup-download" disabled={!!busy} onClick={download}>{busy==='download'?t('بنجهّز الملف…','Preparing the file…'):t('نزّل نسخة احتياطية','Download a backup')}</button>
 <label className="backup-pick" data-disabled={!!busy}>{busy==='verify'?t('بنفحص الملف…','Checking the file…'):t('افحص ملف نسخة','Check a backup file')}
 <input type="file" data-testid="backup-file" accept=".json,application/json" disabled={!!busy} onChange={verify}/></label>
 </div>
 <p className="backup-note">{last?<>{t('آخر تنزيل من المتصفح ده','Last download from this browser')}: <bdi>{date(last)}</bdi></>:t('لسه منزّلتش نسخة من المتصفح ده.','No backup has been downloaded from this browser yet.')}</p>
 <div role="status" data-testid="backup-result">
 {result?.kind==='saved'&&<div className="backup-ok"><p>{t('الملف جاهز. اتأكد إنه اتحفظ في التنزيلات.','The file is ready. Check that it was saved to your downloads.')}</p>
   {result.skipped>0&&<p>{t('ملفات متضمّنتش (روابط أو أسماء غير مدعومة):','Files left out (links or unsupported names):')} <bdi>{result.skipped}</bdi></p>}</div>}
 {result?.kind==='ok'&&<div className="backup-ok"><p>{t('الملف سليم','The file is valid')}</p>
   <dl><div><dt>{t('اتعمل في','Created')}</dt><dd><bdi>{date(result.summary.createdAt)}</bdi></dd></div>
   <div><dt>{t('المشاريع','Projects')}</dt><dd>{result.summary.projects}</dd></div>
   <div><dt>{t('المهام','Tasks')}</dt><dd>{result.summary.tasks}</dd></div>
   <div><dt>{t('الملفات','Files')}</dt><dd>{result.summary.files}</dd></div></dl></div>}
 {result?.kind==='error'&&<div className="backup-error"><p>{problem(result.reason,result.checking)}</p>
   {result.reason==='413'&&<code dir="ltr">{result.checking?'node scripts/backup.mjs verify FILE':'node scripts/backup.mjs create'}</code>}</div>}
 </div>
 <h3>{t('الاسترجاع','Restoring')}</h3>
 <p>{t('الاسترجاع من سطر الأوامر بس. اقفل المكتب الأول، وبعدين شغّل من فولدر المشروع وحط مسار ملفك مكان FILE. أول أمر بيعرض اللي هيتغير من غير ما يكتب حاجة، والتاني بينفّذ.','Restore from the command line only. Stop the office first, then run these in the project folder with your file path instead of FILE. The first shows what would change without writing. The second applies it.')}</p>
 <pre dir="ltr"><code>{'node scripts/backup.mjs restore FILE\nnode scripts/backup.mjs restore FILE '}<span>--apply</span></code></pre>
 </article>
}
