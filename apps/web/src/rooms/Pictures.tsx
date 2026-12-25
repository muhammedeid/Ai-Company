import {useEffect,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import {apart} from './findings.mjs'
import './pictures.css'

// `by` names the control that was pressed just before the picture was taken.
export type Picture={name:string;page:string;view:string;about:string;by?:string;data:string}

// The pictures that the author and the reviewers looked at. Each one is shown whole.
export function Pictures({list,load,name,t,like}:{list:Omit<Picture,'data'>[];load:()=>Promise<Picture[]>;name:string;t:Translate;like?:(name:string,note:string)=>Promise<void>}){
  const [open,show]=useState(false)
  const [pictures,keep]=useState<Picture[]>()
  const [failed,fail]=useState(false)
  const [view,choose]=useState('desktop')
  const [at,go]=useState<number>()
  useEffect(()=>{
    if(!open||pictures)return
    let alive=true
    fail(false)
    load().then(next=>{if(alive)keep(next)},()=>{if(alive)fail(true)})
    return ()=>{alive=false}
  },[open])
  const views=[['desktop',t('كمبيوتر','Computer')],['phone',t('موبايل','Phone')]].filter(([key])=>list.some(p=>p.view===key))
  const shown=pictures?.filter(p=>p.view===view)??[]
  // Open on the settled page. The two early motion shots stay one step back.
  const now=Math.min(at??Math.max(0,shown.findIndex(p=>!/-0[ab]\.jpg$/.test(p.name))),shown.length-1),picture=shown[now]
  const place=(p:Picture)=>{
    const step=p.name.replace(/\.jpg$/,'').split('-').at(-1),by=p.by&&t('«','“')+apart(p.by)+t('»','”')
    return apart(p.page)+' · '+(step==='0a'?t('أول ما فتحت','just after loading'):step==='0b'?t('بعد نص ثانية','half a second later'):
      step==='u1'?t('بعد ملء الخانات','after filling the fields')+(by?t(' والضغط على ',' and pressing ')+by:''):
      step==='u2'?by?t('بعد الضغط على ','after pressing ')+by:t('بعد استخدام الصفحة','after using the page'):
      /^p\d$/.test(step??'')?t('أثناء اللعب ','during the game ')+step!.slice(1):t('مكان ','position ')+step)
  }
  return <details className="pictures" data-testid="pictures" onToggle={e=>show(e.currentTarget.open)}>
    <summary>{t('صور الصفحة اللي الفريق راجعها','The page as the team saw it')} ({list.length})</summary>
    {failed?<p role="alert">{t('الصور ما فتحتش. اقفلها وافتحها تاني.','The pictures did not open. Close and open them again.')}</p>:!pictures?<p>{t('بفتح الصور…','Opening the pictures…')}</p>:!picture?<p>{t('الصور مش موجودة على الجهاز.','The pictures are no longer on this computer.')}</p>:<>
      <div className="pictures-tools">
        <div role="group" aria-label={t('مقاس الشاشة','Screen size')}>{views.map(([key,label])=><button key={key} type="button" aria-pressed={view===key} data-testid={'pictures-'+key} onClick={()=>{choose(key!);go(undefined)}}>{label}</button>)}</div>
        <div><button type="button" disabled={now<1} data-testid="pictures-back" onClick={()=>go(now-1)}>{t('اللي قبلها','Previous')}</button>
          <bdi>{now+1} / {shown.length}</bdi>
          <button type="button" disabled={now>=shown.length-1} data-testid="pictures-next" onClick={()=>go(now+1)}>{t('اللي بعدها','Next')}</button></div>
      </div>
      <figure><img src={picture.data} alt={name+', '+place(picture)} data-view={view}/><figcaption>{place(picture)}</figcaption></figure>
      {like&&<Like {...{like,t}}/>}</>}
  </details>
}

// Marks this work as the level to reach in later projects.
function Like({like,t}:{like:(name:string,note:string)=>Promise<void>;t:Translate}){
  const [title,call]=useState('')
  const [note,say]=useState('')
  const [state,move]=useState<''|'open'|'busy'|'done'|'full'|'failed'>('')
  if(state==='done')return <p role="status" data-testid="like-done">{t('اتحفظ في "شغل عاجبك" في الإعدادات.','Saved under Work you like in Settings.')}</p>
  if(!state)return <button type="button" data-testid="like-open" onClick={()=>move('open')}>{t('عاجبني، خليه مستوى للشغل الجاي','I like it, use it as the level for later work')}</button>
  const save=async()=>{
    move('busy')
    try{await like(title.trim(),note.trim());move('done')}catch(error){move(error instanceof Error&&error.message==='409'?'full':'failed')}
  }
  return <div className="pictures-like">
    <label>{t('اسمه','Name')}<input data-testid="like-name" dir="auto" maxLength={60} value={title} onChange={e=>call(e.target.value)}/></label>
    <label>{t('إيه اللي عاجبك فيه؟ (اختياري)','What do you like about it? (optional)')}<input data-testid="like-note" dir="auto" maxLength={300} value={note} onChange={e=>say(e.target.value)}/></label>
    <small>{t('الصور دي هيشوفها Claude في مشاريع تانية. لو فيها بيانات شخصية أو أسماء عملاء، فكّر قبل ما تحفظ.','Claude will see these pictures in other projects. If they show personal data or client names, think before you save.')}</small>
    <button type="button" className="primary" data-testid="like-save" disabled={state==='busy'||!title.trim()} onClick={()=>void save()}>{state==='busy'?t('جاري الحفظ…','Saving…'):t('احفظه','Save it')}</button>
    {(state==='full'||state==='failed')&&<p role="alert">{state==='full'?t('الرف مليان. امسح واحد من الإعدادات الأول.','The shelf is full. Delete one in Settings first.'):t('ما اتحفظش. جرّب اسم أبسط.','It was not saved. Try a simpler name.')}</p>}
  </div>
}
