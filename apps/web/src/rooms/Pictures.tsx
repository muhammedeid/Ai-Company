import {useEffect,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import './pictures.css'

export type Picture={name:string;page:string;view:string;about:string;data:string}

// The pictures that the author and the reviewers looked at. Each one is shown whole.
export function Pictures({list,load,name,t}:{list:Omit<Picture,'data'>[];load:()=>Promise<Picture[]>;name:string;t:Translate}){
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
    const step=p.name.replace(/\.jpg$/,'').split('-').at(-1)
    return p.page+' · '+(step==='0a'?t('أول ما فتحت','just after loading'):step==='0b'?t('بعد نص ثانية','half a second later'):t('مكان ','position ')+step)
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
      <figure><img src={picture.data} alt={name+', '+place(picture)} data-view={view}/><figcaption><bdi>{place(picture)}</bdi></figcaption></figure></>}
  </details>
}
