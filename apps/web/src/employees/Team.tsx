import {useEffect, useRef, useState} from 'react'
import {Modal, type Translate} from '../dashboard/Projects'
import type {Snapshot} from '../dashboard/client'
import type {Profile, ProfileService, Review, Revision} from './profiles'
import './team.css'
import './office.css'
import {Portrait} from './Portrait'
import {Photo,Face,photo} from './Photo'
import {ChatPanel} from './ChatPanel'

import {Floor} from './Floor'
const roles:Record<string,string> = {
  'frontend-developer':'تطوير الواجهات', 'backend-developer':'تطوير الخوادم', cto:'الإدارة التقنية',
  'qa-engineer':'ضمان الجودة', 'database-engineer':'قواعد البيانات', 'ui-ux-designer':'تصميم تجربة المستخدم',
  'devops-engineer':'التطوير والتشغيل', 'technical-writer':'الكتابة التقنية', 'security-engineer':'أمن المعلومات',
  'mobile-developer':'تطبيقات الموبايل', 'software-architect':'هندسة البرمجيات', 'project-manager':'إدارة المشاريع',
  'code-reviewer':'مراجعة الكود', 'business-analyst':'تحليل الأعمال'
}
export function role(id:string,t:Translate) {
  const english=id.replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase())
  return t(roles[id]??english,english)
}

type Props = {
  first?:string
  visit?:(id:string)=>void
  data: Snapshot
  t: Translate
  service?: ProfileService
  refresh: () => void
  disabled: boolean
}

export function Team({data, t, service, refresh, disabled, visit, first=''}: Props) {
  const [directory, setDirectory] = useState<Revision>()
  const [failed, setFailed] = useState(false)
  const [version, reload] = useState(0)
  const [selected, select] = useState('')
  const [view, display] = useState<'photo'|'edit'|'chat'>('edit')
  const models:Record<string,string>=directory?.models??{}
  const [cards, switchView] = useState(false)
  const [talking, talk] = useState(false)
  const [query, search] = useState('')
  const [filter, choose] = useState('all')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let current = true
    setFailed(false)
    setDirectory(undefined)
    service?.list().then(
      result => { if (current) setDirectory(result) },
      () => { if (current) setFailed(true) }
    )
    return () => { current = false }
  }, [service, data, version])
  const profile = directory?.profiles.find(p => p.id === selected)
  function reset() {
    select('')
    reload(v => v + 1)
  }
  const labels = {
    all:t('كل الفريق','Everyone'), doing:t('معاه مهمة مفتوحة','Task open'), waiting:t('في الانتظار','Waiting'),
    free:t('متاح','Available'), off:t('موقوف','Suspended')
  }
  const desks=data.employees.map((e,index)=>{
    const p=directory?.profiles.find(x=>x.id===e.id)
    const tasks=data.tasks.filter(task=>task.owner===e.id)
    const doing=tasks.find(task=>task.status==='doing')
    const waiting=tasks.find(task=>task.status==='waiting')
    const state:keyof typeof labels=p?.active===false?'off':doing?'doing':waiting?'waiting':'free'
    const current=doing??waiting
    return {e,p,state,current,index,title:role(e.id,t),label:labels[state]}
  })
  const visible=desks.filter(({e,p,state})=>(filter==='all'||filter===state)&&
    [e.id,role(e.id,t),p?.name??e.role,p?.skill,p?.route,p?.modelId,models[p?.route??'']].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  function launch(id:string,mode:typeof view) {display(mode);select(id)}
  return <section className="office">
    <div className="studio-switch" role="group" aria-label={t('طريقة العرض','Office view')}>
      <button disabled={talking} data-testid="view-floor" aria-pressed={!cards} onClick={()=>switchView(false)}>
        {t('المكتب المشترك','Office floor')}
      </button>
      <button disabled={talking} data-testid="view-cards" aria-pressed={cards} onClick={()=>switchView(true)}>
        {t('البطاقات','Cards')}
      </button>
    </div>
    <div className="office-bar">
      <div role="status"><strong>{visible.length} / {desks.length}</strong> {t('من الفريق','team members')}</div>
      <input type="search" data-testid="office-search" aria-label={t('بحث في الفريق','Search team')}
        placeholder={t('اسم، دور، نموذج…','Name, role, model…')} disabled={talking} value={query} onChange={e=>search(e.target.value)}/>
      <select data-testid="office-filter" aria-label={t('حالة العمل','Work status')} disabled={talking} value={filter} onChange={e=>choose(e.target.value)}>
        {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label} ({key==='all'?desks.length:desks.filter(d=>d.state===key).length})</option>)}
      </select>
    </div>
    {failed&&<div role="alert" className="alert">{t('تعذّر تحميل الملفات.','Could not load profiles.')}
      <button onClick={reset}>{t('حاول تاني','Retry')}</button></div>}
    {service&&!directory&&!failed&&<p role="status">{t('تحميل الملفات…','Loading profiles…')}</p>}
    {!visible.length&&<article>{t('مفيش نتائج.','No matching people.')}
      <button onClick={()=>{choose('all');search('')}}>{t('عرض الكل','Show everyone')}</button></article>}
    {!cards&&visible.length>0&&<Floor key={query+'|'+filter} first={first} desks={visible} service={service} t={t}
      locked={disabled||talking} talk={talk} models={models} launch={launch} visit={visit}/>}
    {cards&&<div className="desks">
      {visible.map(({e,p,current,state})=>{
        const picture=photo(e.id)
        const name=p?.name??e.role
        return <article key={e.id} className={'desk is-'+state} data-testid={'desk-'+e.id}>
          <div className="scene">
            {picture?<Face value={picture}/>:<Portrait id={e.id}/>}
            {p&&<button className="photo-btn" disabled={disabled} data-testid={'photo-'+e.id}
              aria-label={t('صورة ','Photo for ')+name} onClick={()=>launch(e.id,'photo')}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>
              </svg>
            </button>}
          </div>
          <div className="desk-info">
            <header><h2><bdi>{name}</bdi></h2><small className="presence">{labels[state]}</small></header>
            <p>{role(e.id,t)}</p>
            {p&&<div className="model-line"><bdi>{p.route}</bdi> · <bdi>{p.modelId||models[p.route]||t('افتراضي','Default')}</bdi></div>}
            <div className="assignment" title={current?.title}>
              {state==='off'?t('إسناد المهام متوقف','Assignments paused'):current?<><bdi>{current.id}</bdi> · <bdi>{current.title}</bdi></>:t('مفيش مهمة قيد التنفيذ','No active task')}
            </div>
            {p&&<div className="desk-actions">
              {visit&&<button data-testid={'assign-'+e.id} disabled={disabled} onClick={()=>visit(e.id)}>{t('المهام والغرف','Tasks & rooms')}</button>}
              <button className="primary" data-testid={'chat-'+e.id} disabled={disabled} onClick={()=>launch(e.id,'chat')}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 4h18v13H9l-6 4zM7 9h10m-10 4h6"/></svg>
                {t('محادثة','Chat')}
              </button>
              <button data-testid={'edit-'+e.id} disabled={disabled} aria-label={t('تعديل ملف ','Edit profile for ')+name} onClick={()=>launch(e.id,'edit')}>
                {t('تعديل الملف','Edit profile')}
              </button>
            </div>}
          </div>
        </article>
      })}
    </div>}
    <small>{t('إعدادات النموذج خاصة بالمكتب وسطر الأوامر. إعدادات Claude وOpenCode مستقلة.','Model preferences apply to this office and CLI. Claude and OpenCode profiles stay separate.')}</small>
    {profile&&directory&&service&&<Modal data={data} t={t} busy={busy} open={select}
      label={view==='edit'?t('ملف الموظف','Employee profile'):profile.name}>
      {view==='edit'?<Editor t={t} original={profile} directory={directory} service={service} busy={busy}
        wait={wait} saved={()=>{reset();refresh()}} reset={reset}/>:
        view==='photo'?<Photo id={profile.id} t={t} close={()=>select('')}/>:
        <>{visit&&<button className="office-link" disabled={busy} onClick={()=>visit(profile.id)}>{t('تكليف أو متابعة مهمة','Assign or resume a task')}</button>}<ChatPanel person={profile} service={service} t={t} busy={busy} wait={wait}/></>}
    </Modal>}
  </section>
}

type EditorProps = {
  t: Translate
  original: Profile
  directory: Revision
  service: ProfileService
  busy: boolean
  wait: (value: boolean) => void
  saved: () => void
  reset: () => void
}
function Editor({t, original, directory, service, busy, wait, saved, reset}: EditorProps) {
  const models:Record<string,string>=directory?.models??{}
  const [draft, set] = useState(original)
  const [review, show] = useState<Review>()
  const [error, fail] = useState('')
  const sections = {
    identity:t('البيانات','Identity'), work:t('العمل','Work'), access:t('الصلاحيات','Access')
  }
  const [section, selectSection] = useState<keyof typeof sections>('identity')
  const body = useRef<HTMLDivElement>(null)
  const reviewTitle = useRef<HTMLHeadingElement>(null)
  const activeSection = useRef<HTMLButtonElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0
    reviewTitle.current?.focus()
  }, [section, review])
  useEffect(() => {
    if (error) alert.current?.focus()
  }, [error])
  function change(patch: Partial<Profile>) {
    set({...draft, ...patch})
    fail('')
  }
  async function submit() {
    if (busy || error === '412') return
    if (!review && (!draft.name.trim() || !draft.avatar.trim() || !draft.persona.trim())) {
      selectSection('identity')
      fail('required')
      return
    }
    wait(true)
    fail('')
    try {
      if (review) {
        await service.change('save', review.profile, review.tag)
        saved()
      } else {
        show(await service.change('preview', draft, directory.tag))
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'network')
    } finally {
      wait(false)
    }
  }
  const fields = {
    name:t('الاسم','Display name'), avatar:t('رمز الصورة','Avatar text'),
    persona:t('وصف الشخصية','Persona'), manager:t('المدير','Manager'),
    skill:t('المهارة','Skill'), route:t('المزوّد والمسار','Provider route'), modelId:t('النموذج المخصّص','Custom model'),
    permissions:t('الصلاحيات','Permissions'), budget:t('الميزانية','Budget'),
    active:t('نشط','Active')
  }
  const options = {
    manager:['owner', ...directory.profiles.map(p=>p.id).filter(id=>id!==draft.id)],
    skill:directory.skills,
    route:directory.routes
  }
  function format(value: string | boolean | number | string[]) {
    if (Array.isArray(value)) return value.join(', ') || t('بدون','None')
    if (typeof value === 'boolean') return value ? t('نعم','Yes') : t('لا','No')
    return String(value)
  }
  const changes = review ? (Object.keys(fields) as (keyof typeof fields)[]).filter(key =>
    JSON.stringify(original[key]) !== JSON.stringify(review.profile[key])
  ) : []
  const name = draft.name.trim() || original.name
  return <form className="profile-editor" onSubmit={e => {e.preventDefault(); void submit()}}>
    <div className="profile-heading">
      <span className="profile-mark" aria-hidden="true" dir="auto">{Array.from(name)[0]}</span>
      <div><h3><bdi>{name}</bdi></h3><small>{role(draft.id,t)}</small></div>
    </div>
    <div className="profile-tabs" role="group" aria-label={t('أقسام الملف','Profile sections')}>
      {review ? <h3 ref={reviewTitle} tabIndex={-1}>{t('راجع التغييرات','Review changes')}</h3> :
        (Object.keys(sections) as (keyof typeof sections)[]).map(key =>
          <button key={key} type="button" disabled={busy} data-testid={'profile-tab-'+key}
            ref={section===key ? activeSection : undefined} aria-pressed={section===key}
            onClick={()=>selectSection(key)}>{sections[key]}</button>
        )}
    </div>
    <div className="profile-body" ref={body}>
      {error && <div ref={alert} tabIndex={-1} role="alert" className="alert" data-testid="error">
        {error==='required' ? t('كمّل الاسم ورمز الصورة ووصف الشخصية.','Enter a name, avatar text and persona.') :
          error==='412' ? t('الملف اتغيّر. حمّل النسخة الجديدة وراجعها.','The profile changed. Reload and review the latest version.') :
          error==='400'||error==='409' ? t('راجع البيانات وتسلسل الإدارة والصلاحيات.','Check profile fields, reporting lines and permissions.') :
          t('تعذّر تأكيد العملية. حدّث قبل إعادة المحاولة.','Could not confirm the operation. Refresh before retrying.')}
        {error!=='required' && <button type="button" onClick={reset}>{t('تجاهل التعديلات وتحديث','Discard edits and refresh')}</button>}
      </div>}
      {review ? <dl data-testid="profile-plan">
        {!changes.length && <div className="span"><dt>{t('مفيش تغييرات','No changes')}</dt><dd/></div>}
        {changes.map(key => <div key={key} className="span">
          <dt>{fields[key]}</dt>
          <dd><del><bdi>{format(original[key]) || '—'}</bdi></del><br/>
            <bdi>{format(review.profile[key]) || '—'}</bdi></dd>
        </div>)}
      </dl> : <fieldset className="fields" disabled={busy} aria-label={sections[section]}>
        {section==='identity' && <>
          {(['name','avatar'] as const).map(key => <label key={key}>
            {fields[key]}
            <input required data-testid={'profile-'+key} dir="auto" maxLength={{name:80,avatar:12}[key]}
              value={draft[key]} onChange={e=>change({[key]:e.target.value})}/>
          </label>)}
          <label className="span">{fields.persona}
            <textarea required data-testid="profile-persona" dir="auto" rows={4} maxLength={600}
              value={draft.persona} onChange={e=>change({persona:e.target.value.replace(/[\r\n]+/g,' ')})}/>
          </label>
        </>}
        {section==='work' && <>
          {(['manager','skill','route'] as const).map(key => <label key={key}>
            {fields[key]}
            <select dir="ltr" data-testid={'profile-'+key} value={draft[key]} onChange={e=>change({[key]:e.target.value})}>
              {options[key].map(value=><option key={value} value={value}>{value}</option>)}
            </select>
          </label>)}
          <label>{fields.modelId}
            <input dir="ltr" list="route-models" data-testid="profile-modelId" maxLength={100} value={draft.modelId}
              placeholder={models[draft.route]||'Default'} onChange={e=>change({modelId:e.target.value})}/>
          </label>
          <small className="span">{t('سيبه فاضي للنموذج الافتراضي. اختيار النموذج مش بيفعّل اتصال خارجي.','Leave blank for the default. Selecting a model does not enable external chat.')}</small>
          <datalist id="route-models">{models[draft.route]&&<option value={models[draft.route]}/>}</datalist>
        </>}
        {section==='access' && <>
          <label>{fields.budget}<input type="number" readOnly value={draft.budget} data-testid="profile-budget"/></label>
          <fieldset className="permissions span">
            <legend>{fields.permissions}</legend>
            {!original.allowed.length && t('بدون','None')}
            {original.allowed.map(permission=><label className="check" key={permission}>
              <input type="checkbox" checked={draft.permissions.includes(permission)}
                onChange={e=>change({permissions:e.target.checked ?
                  [...draft.permissions,permission] : draft.permissions.filter(p=>p!==permission)})}/>
              <bdi>{permission}</bdi>
            </label>)}
          </fieldset>
          <label className="check span">
            <input type="checkbox" data-testid="profile-active" checked={draft.active} onChange={e=>change({active:e.target.checked})}/>
            {fields.active}
          </label>
          {!draft.active && <small className="span">{t('مش هيتسند له شغل جديد.','No new work will be assigned.')}</small>}
        </>}
      </fieldset>}
    </div>
    <footer>
      {review && <button type="button" disabled={busy} onClick={()=>{show(undefined);fail('');requestAnimationFrame(()=>activeSection.current?.focus())}}>{t('رجوع','Back')}</button>}
      <button type="submit" className="primary" disabled={busy||error==='412'} data-testid={review?'profile-save':'profile-preview'}>
        {busy ? t('لحظة…','Working…') : review ? t('حفظ التغييرات','Save changes') : t('معاينة','Preview changes')}
      </button>
    </footer>
  </form>
}
