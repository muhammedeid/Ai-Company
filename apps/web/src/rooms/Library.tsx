import {Tree,DocumentView} from './Documents'
import {useEffect,useState,useMemo,useDeferredValue} from 'react'
import type {Translate} from '../dashboard/Projects'
import './library.css'

type Props={teamCount:number;project:string;t:Translate;attach:(value:string)=>void}
type Entry={path:string;file:Blob;text?:string}
type Shelf={version:number;files:Entry[]}
const MB=1024*1024
const bytes=(files:Entry[])=>files.reduce((total,item)=>total+item.file.size,0)
const size=(n:number)=>n>=MB?(n/MB).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'

// Serialize read/check/write so a stale tab cannot replace a newer shelf.
function access(project:string,next?:Shelf):Promise<Shelf>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('office.project.library',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('projects')
    open.onerror=()=>reject(Error('open'))
    open.onblocked=()=>{open.onsuccess=()=>open.result.close();reject(Error('blocked'))}
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction('projects',next?'readwrite':'readonly')
      db.close()
      tx.onabort=()=>reject(Error('storage'))
      const store=tx.objectStore('projects')
      const read=store.get(project)
      read.onsuccess=()=>{
        const current:Shelf=read.result??{version:0,files:[]}
        if(next){
          if(next.version!==current.version+1){tx.abort();return}
          store.put(next,project)
        }
        tx.oncomplete=()=>resolve(next??current)
      }
    }
  })
}

const excluded=/^(?:\.|node_modules$|vendor$|__pycache__$|dist$|build$|target$|coverage$|venv$|env$|bower_components$|id_(?:rsa|dsa|ecdsa|ed25519)|kubeconfig|.*(?:credential|passw(?:or)?d|passphrase|secret|token|private[-_]?key|api[-_]?key|\.pem\b|\.key\b|\.env\b))/i
const textual=/\.(?:txt|md|markdown|mdx|rst|csv|tsv|jsonc?|ya?ml|toml|xml|html?|css|scss|less|[cm]?[jt]sx?|vue|svelte|py|java|go|rs|rb|php|sql|sh|bash|ps1|bat|cmd|cs|cpp|c|h|kt|swift|dart|gradle|graphql)$/i
async function inspect(file:File,path:string):Promise<Entry|undefined>{
  if(path.length>360||path.split('/').some(part=>!part||excluded.test(part.normalize("NFKC").trim()))||
    /[\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path)||file.size>5*MB)return
  if(textual.test(path)||/(^|\/)(?:Dockerfile|Makefile|README)$/i.test(path)){
    if(file.size>512*1024)return
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    if(/[\u0000-\u0008\u000e-\u001f]|-----BEGIN [\w ]*PRIVATE KEY-----|(?:passw(?:or)?d|passphrase|api[_-]?key|access[_-]?token|secret)["']?\s*[:=]\s*\S|(?:gh[pousr]_|sk-|github_pat_)[\w-]{16,}/i.test(text))return
    return {path,file:file.slice(),text}
  }
  const h=String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()))
  const type=/\.png$/i.test(path)&&h.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    /\.jpe?g$/i.test(path)&&h.startsWith('\xff\xd8\xff')?'image/jpeg':
    /\.webp$/i.test(path)&&h.startsWith('RIFF')&&h.endsWith('WEBP')?'image/webp':
    /\.pdf$/i.test(path)&&h.startsWith('%PDF-')?'application/pdf':''
  if(type)return {path,file:file.slice(0,file.size,type)}
}

export function Library(props:Props){
  return <Collection {...props} key={props.project}/>
}
function Collection({teamCount,project,t,attach}:Props){
  const [shelf,setShelf]=useState<Shelf>()
  const [busy,wait]=useState(true)
  const [failed,fail]=useState(false)
  const [version,reload]=useState(0)
  const [stage,review]=useState<Entry[]>([])
  const [skipped,skip]=useState(0)
  const [query,filter]=useState('')
  const [selected,select]=useState('')
  const [remove,confirm]=useState(false)
  useEffect(()=>{
    let live=true
    wait(true)
    fail(false)
    access(project).then(result=>{if(live)setShelf(result)},()=>{if(live)fail(true)})
      .finally(()=>{if(live)wait(false)})
    return ()=>{live=false}
  },[project,version])
  const files=shelf?.files??[]
  const needle=useDeferredValue(query.trim().toLowerCase())
  const results=useMemo(()=>files.map(item=>{
    const hit=needle&&item.text?item.text.toLowerCase().indexOf(needle):-1
    return {item,hit}
  }).filter(({item,hit})=>hit>=0||item.path.toLowerCase().includes(needle)),[files,needle])
  const visible=results.map(row=>row.item)
  const current=visible.find(item=>item.path===selected)
  async function prepare(input:HTMLInputElement){
    const batch=input.files
    if(!batch?.length)return
    const total=batch.length
    const candidates=Array.from({length:Math.min(total,5000)},(_,i)=>batch[i])
    input.value=''
    wait(true)
    confirm(false)
    const paths=new Set(files.map(item=>item.path))
    let used=bytes(files)
    const accepted:Entry[]=[]
    for(const file of candidates){
      if(paths.size>=150||accepted.length>=60)break
      const path=file.webkitRelativePath||file.name
      if(paths.has(path)||used+file.size>20*MB)continue
      const item=await inspect(file,path).catch(()=>undefined)
      if(item){accepted.push(item);paths.add(path);used+=file.size}
    }
    skip(total-accepted.length)
    review(accepted)
    wait(false)
  }
  async function save(items:Entry[],focus=''){
    if(!shelf||busy)return
    wait(true)
    try{
      setShelf(await access(project,{version:shelf.version+1,files:items}))
      filter('')
      select(focus)
      skip(0)
    }catch{fail(true)}
    finally{review([]);confirm(false);wait(false)}
  }
  return <section className="project-library" data-testid="library" aria-busy={busy}>
    <div className="library-row">
      <h3>{t('ملفات المشروع','Project files')} · <bdi>{project}</bdi> · {teamCount+files.length}</h3>
      <small>{t('تسليمات الفريق','Team files')} {teamCount} · {t('ملفات مستوردة','Imports')} {files.length}/150 · {size(bytes(files))} / 20 MB</small>
    </div>
    <p>{t('نسخ محلية في المتصفح على العنوان ده. اختار متطلبات أو كود أو سكربتات أو تصميمات.','Snapshots stay in this browser at this address. Choose requirements, code, scripts or mockups.')}</p>
    <small>{t('نصوص حتى ٥١٢ كيلوبايت، وصور PNG وJPEG وWebP وملفات PDF حتى ٥ ميجابايت. أول ٦٠ ملف مناسب من أول ٥٠٠٠.','Text up to 512 KB. PNG, JPEG, WebP and PDF up to 5 MB. First 60 eligible files among the first 5,000.')}</small>
    {failed?<div role="alert">{t('تعذّر تحديث التخزين المحلي. راجع المساحة وأعد التحميل.','Local storage unavailable or changed. Check space and reload.')}
      <button type="button" onClick={()=>reload(v=>v+1)}>{t('إعادة التحميل','Reload')}</button></div>:
    <fieldset disabled={busy||!shelf}>
      <div className="library-row">
        <label>{t('اختار ملفات','Choose files')}<input type="file" multiple data-testid="library-files"
          disabled={!!stage.length} onChange={e=>prepare(e.currentTarget)}/></label>
        <label>{t('اختار مجلد','Choose folder')}<input type="file" multiple data-testid="library-folder"
          ref={node=>{node?.setAttribute('webkitdirectory','')}} disabled={!!stage.length} onChange={e=>prepare(e.currentTarget)}/></label>
      </div>
      {!!skipped&&<p role="status">{t('تم تخطي ملفات حساسة أو مكررة أو غير مدعومة أو فوق الحد','Skipped sensitive, duplicate, unsupported or over-limit files')} · {skipped}</p>}
      {stage.length>0?<div className="library-stage">
        <strong>{t('راجع الملفات واستبعد أي أسرار قبل الحفظ. الفحص مش شامل.','Check for secrets before saving. Filtering can miss sensitive content.')}</strong>
        <div className="library-paths">
          {stage.map(item=><button type="button" key={item.path} onClick={()=>review(stage.filter(x=>x!==item))}>
            <bdi dir="ltr">{item.path}</bdi><small>{size(item.file.size)}</small>{t('استبعاد','Exclude')}</button>)}
        </div>
        <div className="library-row">
          <button type="button" data-testid="library-confirm" className="primary" onClick={()=>save([...files,...stage],stage[0].path)}>
            {t('تأكيد الحفظ محليًا','Confirm local save')} · {stage.length}</button>
          <button type="button" onClick={()=>{review([]);skip(0)}}>{t('إلغاء','Cancel')}</button>
        </div>
      </div>:files.length>0&&<>
        <input type="search" maxLength={160} data-testid="library-search" aria-label={t('بحث في المسار والمحتوى','Search paths and text')}
          placeholder={t('ابحث في المسار أو محتوى الملفات النصية…','Search paths or file contents…')} value={query} onChange={e=>{filter(e.target.value);confirm(false)}}/>
        {needle&&<small role="status">{t('ملفات مطابقة في المشروع','Matching project files')} · {visible.length}</small>}
        <div className="library-paths">
          <Tree paths={visible.map(item=>item.path)} leaf={(name,i)=>{const {item,hit}=results[i];return <button type="button" key={item.path} data-testid="library-item" aria-pressed={current===item}
            onClick={()=>{select(item.path);confirm(false)}}><span className="library-match"><bdi dir="ltr">{name}</bdi>
              {hit>=0&&item.text&&<small data-testid="library-match" dir="auto">
                {item.text.slice(Math.max(0,hit-36),hit)}<mark>{item.text.slice(hit,hit+needle.length)}</mark>{item.text.slice(hit+needle.length,hit+needle.length+60)}
              </small>}</span><small>{size(item.file.size)}</small></button>}}/>
          {!visible.length&&<p>{t('مفيش نتائج','No matches')}</p>}
        </div>
        {current&&<>
          <Preview key={current.path} needle={needle} item={current} t={t} attach={attach}/>
          {remove?<div className="library-row">
            <span>{t('تمسح النسخة المحلية دي؟','Remove this local snapshot?')}</span>
            <button type="button" data-testid="library-delete" onClick={()=>save(files.filter(x=>x!==current))}>{t('تأكيد الحذف','Confirm removal')}</button>
            <button type="button" onClick={()=>confirm(false)}>{t('إلغاء','Cancel')}</button>
          </div>:<button type="button" data-testid="library-remove" onClick={()=>confirm(true)}>{t('حذف النسخة المحلية','Remove snapshot')}</button>}
        </>}
      </>}
    </fieldset>}
    {busy&&<p role="status">{t('جاري تجهيز الملفات…','Preparing files…')}</p>}
  </section>
}

function Preview({item,t,attach,needle}:{item:Entry;needle:string}&Pick<Props,'t'|'attach'>){
  const prefix=item.path+'\n'
  const limit=2000-prefix.length
  const clip=(s:string)=>s.slice(0,limit).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g,'')
  const [excerpt,edit]=useState(()=>clip(item.text??''))
  const [cursor,move]=useState({needle:'',pos:-1})
  const body=item.text??''
  const lower=useMemo(()=>body.toLowerCase(),[body])
  const start=cursor.needle===needle?cursor.pos+1:0
  const next=needle?lower.indexOf(needle,start):-1
  const match=next<0&&needle?lower.indexOf(needle):next
  const [url,setURL]=useState('')
  const image=item.file.type.startsWith('image/')
  useEffect(()=>{
    const src=URL.createObjectURL(image?item.file:item.file.slice(0,item.file.size,'application/octet-stream'))
    setURL(src)
    return ()=>URL.revokeObjectURL(src)
  },[item.file,image])
  return <div className="library-stage">
    <div className="library-row">
      <strong><bdi dir="ltr">{item.path}</bdi></strong>
      {url&&<a href={url} download={item.path.split('/').at(-1)} data-testid="library-download">{t('تنزيل','Download')}</a>}
    </div>
    {image&&url&&<img src={url} alt={item.path} decoding="async"/>}
    {item.text!==undefined&&<DocumentView name={item.path} text={item.text} t={t}/>}
    {item.text!==undefined?<details><summary>{t('اختيار مقتطف من المصدر','Select excerpt from source')}</summary><label>{t('حدّد جزء من النص لتعديل المقتطف','Select text to replace the excerpt')}
      <textarea readOnly rows={7} dir="auto" spellCheck={false} value={item.text}
        onSelect={e=>{
          const el=e.currentTarget
          if(el.selectionEnd>el.selectionStart)edit(clip(el.value.slice(el.selectionStart,el.selectionEnd)))
        }}/>
    </label></details>:<small>{t('اكتب وصف للغرفة. الملف نفسه مش هيترفق.','Describe the file for the room. The file itself stays local.')}</small>}
    {match>=0&&<button type="button" data-testid="library-use-match" onClick={()=>{
      const from=Math.max(0,match-260)
      edit(clip(body.slice(from,match+needle.length+420)))
      move({needle,pos:match})
    }}>{t('استخدم الجزء المطابق','Use matching passage')} · {t('سطر','Line')} {body.slice(0,match).split('\n').length}</button>}
    <label>{t('المقتطف مع المسار','Excerpt including path')} · {prefix.length+excerpt.length}/2000
      <textarea data-testid="library-excerpt" dir="auto" rows={4} maxLength={limit} value={excerpt}
        onChange={e=>edit(clip(e.target.value))}/>
    </label>
    <button type="button" className="primary" data-testid="library-attach" disabled={!excerpt.trim()}
      onClick={()=>attach(prefix+excerpt)}>{t('إرفاق النص بالغرفة','Attach text to room')}</button>
  </div>
}
