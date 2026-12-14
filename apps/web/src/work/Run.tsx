import {useEffect,useState} from 'react'
import type {Task} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import './run.css'

type Action = 'draft' | 'review'
type Info = {title:string,acceptance:string,revision:string,author:string,reviewer:string,providers:string[],remaining:number}
export interface RunService {
  info(id:string):Promise<Info>
  send(id:string,body:{
    revision:string,action:Action,provider:string,consent:true,filename:string,source:string,proposal:string
  }):Promise<{text:string,remaining:number}>
}

const limit = 3000
const names = ['instinct','haiku','sonnet','opus']
const validName = (name:string) => name.length<=100 &&
  /^(?!con\.|prn\.|aux\.|nul\.|com\d\.|lpt\d\.)[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.(?:js|ts|tsx|css|html|py|cs|md|txt)$/i.test(name)
const validText = (s:string) => s.length<=limit && !s.includes('\0')

function Changes({source,proposal,t}:{source:string,proposal:string,t:Translate}) {
  const a = source ? source.split('\n') : [], b = proposal.split('\n')
  let start = 0, end = 0
  while(start<a.length && a[start]===b[start]) start++
  while(end<Math.min(a.length,b.length)-start && a[a.length-end-1]===b[b.length-end-1]) end++
  const lines = (items:string[],sign:string) => items.slice(start,items.length-end)
    .map((line,i)=>sign+' '+(start+i+1)+'  '+line+'\n').join('')
  return <div className="run-diff">
    <strong>{t('نطاق التعديل من سطر','Changed range from line')} {start+1}</strong>
    <pre dir="ltr" tabIndex={0}><del>{lines(a,'−')}</del><ins>{lines(b,'+')}</ins></pre>
  </div>
}

type Props = {task:Task,t:Translate,service?:RunService}
export function Run(props:Props) {
  return <Workspace key={props.task.id} {...props}/>
}

function Workspace({task,t,service}:Props) {
  const [info,setInfo] = useState<Info>()
  const [filename,setFilename] = useState('')
  const [source,setSource] = useState('')
  const [proposal,setProposal] = useState('')
  const [provider,select] = useState('')
  const [consent,authorize] = useState(false)
  const [approved,approve] = useState(false)
  const [review,setReview] = useState('')
  const [busy,wait] = useState<Action|'file'>()
  const [error,fail] = useState('')

  useEffect(()=>{
    let active = true
    setInfo(undefined)
    setReview('')
    approve(false)
    select('')
    authorize(false)
    service?.info(task.id).then(data=>{
      if(!active)return
      if(data.author!==task.owner || data.title!==task.title || data.acceptance!==(task.acceptance??'')){
        fail('412')
        return
      }
      setInfo(data)
    }).catch(()=>{if(active)fail('info')})
    return ()=>{active=false}
  },[service,task.id,task.title,task.acceptance,task.owner])

  function reset() {
    authorize(false)
    approve(false)
    setReview('')
    fail('')
  }

  async function openFile(file:File) {
    reset()
    wait('file')
    try {
      if(!validName(file.name) || file.size>4*limit) throw Error()
      const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      if(!validText(text)) throw Error()
      setFilename(file.name)
      setSource(text)
    } catch { setFilename('');setSource('');fail('file') }
    finally { wait(undefined) }
  }

  const ready = validName(filename) && validText(source)
  const changed = ready && !!proposal.trim() && validText(proposal) && source!==proposal
  const canSend = !!(service && info && info.remaining>0 && provider && consent && ready && !busy)
  async function request(action:Action) {
    if(!canSend || !service || !info || (action==='draft' ? proposal : !changed)) return
    reset()
    wait(action)
    try {
      const result = await service.send(task.id,{
        revision:info.revision,action,provider,consent:true,filename,source,proposal
      })
      setInfo({...info,remaining:result.remaining})
      if(action==='draft') setProposal(result.text)
      else setReview(result.text)
    } catch(e) {
      const code=e instanceof Error ? e.message : 'send'
      if(code==='429') setInfo({...info,remaining:0})
      else {
        const latest=await service.info(task.id).catch(()=>undefined)
        if(!latest || latest.revision!==info.revision){
          setInfo(undefined)
          select('')
          fail(latest?'412':'info')
          return
        }
        setInfo(latest)
      }
      fail(code||'send')
    } finally { wait(undefined) }
  }

  const copy = filename.replace(/\.[^.]+$/,'.proposed$&')
  function download() {
    if(!approved || !changed || busy) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([proposal],{type:'text/plain;charset=utf-8'}))
    link.download = copy
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }

  return <section className="run" data-testid="run">
    <h3>{t('تعديل ملف واحد','Edit one file')}</h3>
    <p>{t('المسودة محلية لحد ما تقفل النافذة. امسح أي أسرار قبل الإرسال.','Drafts stay here until you close the dialog. Remove secrets before sending.')}</p>
    <fieldset disabled={!!busy}>
      <label>{t('اختار ملف نصي أو الصق المحتوى تحت','Choose a text file or paste below')}
        <input type="file" data-testid="run-file" disabled={!!proposal}
          accept=".js,.ts,.tsx,.css,.html,.py,.cs,.md,.txt" onChange={e=>{
            const file=e.target.files?.[0]
            e.target.value=''
            if(file) void openFile(file)
          }}/>
        <small dir="ltr">UTF-8 · js, ts, tsx, css, html, py, cs, md, txt</small>
      </label>
      <label>{t('اسم الملف من غير مسار','Filename without a path')}
        <input dir="ltr" data-testid="run-filename" placeholder="example.ts" value={filename}
          onChange={e=>{reset();setFilename(e.target.value)}}/>
        {filename && !validName(filename) && <small className="run-warning">{t('راجع الاسم والامتداد.','Check the name and extension.')}</small>}
      </label>
      <label>{t('المحتوى الأصلي','Original source')} · {source.length}/{limit}
        <textarea dir="ltr" data-testid="run-source" rows={5} spellCheck={false} value={source}
          onChange={e=>{reset();setSource(e.target.value)}}/>
      </label>
      <label>{t('الصق المسودة أو اطلبها من مزوّد','Paste a draft or request one below')} · {proposal.length}/{limit}
        <textarea dir="ltr" data-testid="run-proposal" rows={5} spellCheck={false} value={proposal}
          onChange={e=>{reset();setProposal(e.target.value)}}/>
      </label>
      {(source.length>limit || proposal.length>limit) && <p role="alert" className="run-warning">
        {t('الحد ٣٠٠٠ حرف لكل نص.','Each text is limited to 3,000 characters.')}</p>}
      {info && <div className="run-call">
        <label>{t('طريقة العمل','Provider')} · {t('الطلبات المتبقية','Calls left')} <bdi data-testid="run-remaining">{info.remaining}</bdi>
          <select data-testid="run-provider" value={provider} onChange={e=>{select(e.target.value);authorize(false)}}>
            <option value="">{t('يدوي','Manual')}</option>
            {names.filter(name=>info.providers.includes(name)).map(name=>
              <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {!info.providers.length&&<small>{t('الوضع اليدوي متاح. فعّل Claude أو Instinct عند تشغيل السيرفر لطلب مسودة.','Manual mode available. Enable Claude or Instinct at server startup to request a draft.')}</small>}
        {provider && <>
          <small>{t('الحد ٦ محاولات للملفات لكل تشغيل للسيرفر، بما فيها المحاولات الفاشلة. راجع حدود اشتراكك قبل الإرسال.','Six file requests per server session, including failed attempts. Check subscription limits before sending.')}</small>
          {provider==='instinct' && <strong className="run-warning">
            {t('تنبيه: الطلب ممكن يظهر في محادثة تيليجرام مشتركة.','Requests may be visible in a shared Telegram chat.')}</strong>}
          <label className="run-check">
            <input type="checkbox" data-testid="run-consent" checked={consent} onChange={e=>authorize(e.target.checked)}/>
            <span>{t('موافق أبعت عنوان المهمة ومعايير القبول والدور واسم الملف ومحتواه','Send the task title, acceptance criteria, role, filename and source')}
            {proposal && t(' والمسودة للمراجعة',' plus the draft for review')}
            {t(' مرة واحدة إلى ',' once to ')}<bdi>{provider}</bdi>.</span>
          </label>
          <button type="button" data-testid="run-draft" disabled={!canSend || !!proposal} onClick={()=>request('draft')}>
            {t('طلب مسودة','Request draft')} · <bdi>{info.author}</bdi></button>
          <button type="button" data-testid="run-review" disabled={!canSend || !changed} onClick={()=>request('review')}>
            {t('مراجعة مستقلة اختيارية','Optional independent review')} · <bdi>{info.reviewer}</bdi></button>
        </>}
      </div>}
    </fieldset>
    <div role="status" aria-live="polite">{busy && <progress/>}
      {busy==='file' ? t('جاري قراءة الملف…','Reading file…') :
       busy==='draft' ? t('جاري إعداد المسودة…','Drafting…') :
       busy==='review' ? t('جاري المراجعة…','Reviewing…') : ''}
    </div>
    {error && <p role="alert" className="alert">
      {error==='file' ? t('راجع اسم الملف وترميزه وحجمه.','Check filename, UTF-8 encoding and length.') :
       error==='info' ? t('المزوّد غير متاح. تقدر تكمّل يدوي.','Providers unavailable. You can continue manually.') :
       error==='412' ? t('بيانات المهمة اتغيّرت. انسخ المسودة قبل التحديث.','Task changed. Copy your draft before refreshing.') :
       error==='429' ? t('وصلت لحد الطلبات.','Request limit reached.') :
       t('الطلب فشل. راجع الحالة قبل المحاولة تاني.','Request failed. Check status before retrying.')}
    </p>}
    {review && <div><strong>{t('رأي المراجع','Reviewer feedback')}</strong>
      <pre dir="auto" data-testid="run-feedback">{review}</pre></div>}
    {changed && <Changes source={source} proposal={proposal} t={t}/>}
    {source && source===proposal && <p>{t('مفيش تغييرات.','No changes.')}</p>}
    <label className="run-check">
      <input type="checkbox" data-testid="run-approve" disabled={!changed || !!busy} checked={approved}
        onChange={e=>approve(e.target.checked)}/>
      {t('راجعت التعديلات وموافق أنزّل نسخة جديدة.','I reviewed the changes and approve a new copy.')}
    </label>
    <button type="button" className="primary" data-testid="run-download" disabled={!approved || !changed || !!busy} onClick={download}>
      {t('تنزيل نسخة','Download copy')} {changed && <bdi>{copy}</bdi>}
    </button>
    <small>{t('الملف الأصلي وحالة المهمة زي ما هم. الكود مش هيتشغّل.','The original file and task status stay unchanged. No code runs.')}</small>
  </section>
}
