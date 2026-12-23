import {useEffect,useRef,useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import './preview.css'

type Size=[scroll:number,width:number,filled:boolean]
type Result={size?:Size;notes:string[]}
const screens={phone:[390,700],wide:[1280,760]} as const
type Screen=keyof typeof screens
const names=Object.keys(screens) as Screen[]
const blank=():Record<Screen,Result>=>({phone:{notes:[]},wide:{notes:[]}})

// Runs a delivered page in a sandboxed frame at two widths. The page has no access to
// the Office or to other files, and ordinary network requests are blocked. Its messages are shown as plain text.
export function PagePreview({name,load,t,onIssue}:{name:string;load:()=>Promise<string>;t:Translate;onIssue?:(text:string)=>void}){
  const [url,address]=useState('')
  const [failed,fail]=useState(false)
  const [round,again]=useState(0)
  const [screen,choose]=useState<Screen>('phone')
  const [results,record]=useState(blank)
  const [room,measure]=useState(0)
  const stage=useRef<HTMLDivElement>(null)
  const frames=useRef<Partial<Record<Screen,HTMLIFrameElement|null>>>({})
  useEffect(()=>{
    let alive=true
    address('');fail(false);record(blank())
    load().then(next=>{if(alive)address(next)},()=>{if(alive)fail(true)})
    return ()=>{alive=false}
  },[round])
  useEffect(()=>{
    const watch=new ResizeObserver(([entry])=>measure(entry!.contentRect.width))
    watch.observe(stage.current!)
    return ()=>watch.disconnect()
  },[])
  useEffect(()=>{
    const hear=(event:MessageEvent)=>{
      const from=names.find(key=>event.source&&frames.current[key]?.contentWindow===event.source)
      const {officePreview:kind,value}=event.data??{}
      if(!from)return
      if(kind==='size'&&Array.isArray(value)&&Number.isFinite(value[0])&&Number.isFinite(value[1]))
        record(old=>({...old,[from]:{...old[from],size:[value[0],value[1],value[2]===true]}}))
      else if(['error','missing','blocked'].includes(kind)&&typeof value==='string'){
        const text=(kind==='error'?t('خطأ في الكود: ','Script error: '):kind==='missing'?t('ملف متحمّلش: ','File did not load: '):t('حاجة من بره الشغل اتمنعت: ','Blocked, not part of the delivery: '))+value.slice(0,200)
        record(old=>old[from].notes.includes(text)||old[from].notes.length>5?old:{...old,[from]:{...old[from],notes:[...old[from].notes,text]}})
      }
    }
    window.addEventListener('message',hear)
    return ()=>window.removeEventListener('message',hear)
  },[t])
  const label={phone:t('موبايل','Phone'),wide:t('كمبيوتر','Computer')}
  const issues=names.flatMap(key=>{
    const {size}=results[key]
    if(!size)return []
    return [...(size[0]>size[1]+1?[label[key]+' ('+size[1]+'px): '+t('الصفحة بتتمرر بالعرض. عرضها ','the page scrolls sideways. Its width is ')+size[0]+'px'+t(' بدل ',' instead of ')+size[1]+'px.']:[]),
      ...(size[2]?[]:[label[key]+': '+t('الصفحة فاضية.','the page is empty.')])]
  })
  const problems=[...issues,...new Set(names.flatMap(key=>results[key].notes))]
  const ready=names.every(key=>results[key].size)
  const [width,height]=screens[screen]
  const scale=room?Math.min(1,room/width):1
  return <div className="page-preview" data-testid="page-preview">
    <div className="page-preview-tools">
      <div role="group" aria-label={t('مقاس الشاشة','Screen size')}>{names.map(key=><button key={key} type="button" aria-pressed={screen===key} data-testid={'preview-'+key} onClick={()=>choose(key)}>{label[key]}</button>)}</div>
      <button type="button" data-testid="preview-reload" onClick={()=>again(round+1)}>{t('ابدأ من الأول','Start over')}</button>
    </div>
    <div className="page-preview-result" role="status" data-testid="preview-result" data-state={failed?'failed':!ready?'checking':problems.length?'issues':'ok'}>
      {failed?t('المعاينة ما فتحتش. حدّث الصفحة وجرّب تاني.','The preview did not open. Refresh the page and try again.'):
        problems.length?<><strong>{t('الصفحة فيها مشكلة','This page has a problem')}</strong><ul>{problems.map(text=><li key={text} dir="auto">{text}</li>)}</ul>
          {onIssue&&<button type="button" data-testid="preview-issue" onClick={()=>onIssue(problems.join(' ').slice(0,500))}>{t('اطلب تصليحها','Ask for a fix')}</button>}</>:
        ready?t('الصفحة اشتغلت على المقاسين من غير أخطاء ومن غير تمرير بالعرض.','The page ran at both sizes with no errors and no sideways scrolling.'):t('بفحص الصفحة…','Checking the page…')}
    </div>
    <div ref={stage} className="page-preview-stage" style={{height:height*scale}}>
      {url&&names.map(key=>{
        const [w,h]=screens[key],shown=key===screen
        return <iframe key={key} ref={el=>{frames.current[key]=el}} title={name+' · '+label[key]} src={url} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer"
          data-testid={'preview-frame-'+key} aria-hidden={!shown} tabIndex={shown?0:-1} className={shown?'':'is-aside'}
          style={{width:w,height:h,left:shown?Math.max(0,(room-w*scale)/2):0,transform:'scale('+(shown?scale:1)+')'}}/>
      })}
    </div>
    <small>{t('شغالة معزولة: مالهاش وصول للمكتب، وطلبات الإنترنت العادية ممنوعة. جرّب ببيانات وهمية بس، وهي بتتمسح لما تقفلها.','Runs in isolation: no access to the Office, and ordinary internet requests are blocked. Use made-up data only. It is discarded when you close the preview.')}</small>
  </div>
}
