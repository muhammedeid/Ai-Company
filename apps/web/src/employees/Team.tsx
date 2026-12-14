import {useEffect, useRef, useState} from 'react'
import {Modal, Person, type Translate} from '../dashboard/Projects'
import type {Snapshot} from '../dashboard/client'
import type {Profile, ProfileService, Review, Revision} from './profiles'
import './team.css'

type Props = {
  data: Snapshot
  t: Translate
  service?: ProfileService
  refresh: () => void
  disabled: boolean
}

export function Team({data, t, service, refresh, disabled}: Props) {
  const [directory, setDirectory] = useState<Revision>()
  const [failed, setFailed] = useState(false)
  const [version, reload] = useState(0)
  const [selected, select] = useState('')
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
  return <>
    <p>{t("التعديلات محلية للشركة وسطر الأوامر فقط. إعدادات Claude وOpenCode مستقلة.","Edits apply to this office and CLI only. Claude and OpenCode profiles stay separate.")}</p>
    {failed && <div role="alert" className="alert">
      {t('تعذّر تحميل الملفات.','Could not load profiles.')}
      <button onClick={reset}>{t('حاول تاني','Retry')}</button>
    </div>}
    {service && !directory && !failed && <p role="status">{t('تحميل الملفات…','Loading profiles…')}</p>}
    <div className="team">
      {!data.employees.length && t('مفيش أعضاء في الفريق','No team members')}
      {data.employees.map(e => {
        const p = directory?.profiles.find(x => x.id === e.id)
        return <article key={e.id}>
          {p ? <span className="person">
            <bdi className="initials" aria-hidden="true">{p.avatar}</bdi>
            <bdi>{p.name}</bdi>
          </span> : <Person data={data} id={e.id}/>}
          <h3 dir="auto">{e.id}</h3>
          <p>{t('المدير','Manager')} · <bdi>{p?.manager ?? e.manager}</bdi></p>
          <p>{t('المهارة','Skill')} · <bdi>{p?.skill ?? e.skill}</bdi></p>
          <strong>{t('قيد التنفيذ','In progress')} · {data.tasks.filter(x => x.owner === e.id && x.status === 'doing').length}</strong>
          {p && <>
            <small>{p.active ? t('نشط','Active') : t('موقوف','Suspended')}</small>
            <button className="profile-action" data-testid={'edit-'+p.id} disabled={disabled}
              aria-label={t('تعديل ملف ','Edit profile for ')+p.name} onClick={() => select(p.id)}>
              {t('تعديل الملف','Edit profile')}
            </button>
          </>}
        </article>
      })}
    </div>
    {profile && directory && service && <Modal data={data} t={t} busy={busy} open={select}
      label={t('ملف الموظف','Employee profile')}>
      <Editor t={t} original={profile} directory={directory} service={service} busy={busy}
        wait={wait} saved={() => { reset(); refresh() }} reset={reset}/>
    </Modal>}
  </>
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
  const [draft, set] = useState(original)
  const [review, show] = useState<Review>()
  const [error, fail] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [review, error])
  function change(patch: Partial<Profile>) {
    set({...draft, ...patch})
    fail('')
  }
  async function submit() {
    if (busy || error === '412') return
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
    skill:t('المهارة','Skill'), route:t('مسار التنفيذ','Route'),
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
  return <form className="profile-editor" onSubmit={e => {e.preventDefault(); void submit()}}>
    <h3 ref={heading} tabIndex={-1}>{review ? t('راجع التغييرات','Review changes') : t('تعديل','Edit')} · <bdi>{draft.id}</bdi></h3>
    {review ? <dl data-testid="profile-plan">
      {(Object.keys(fields) as (keyof typeof fields)[]).map(key => {
        const before = format(original[key])
        const after = format(review.profile[key])
        return <div key={key} className="span">
          <dt>{fields[key]}</dt>
          <dd>{before !== after && <><del><bdi>{before}</bdi></del><br/></>}<bdi>{after}</bdi></dd>
        </div>
      })}
    </dl> : <fieldset className="fields" disabled={busy}>
      {(['name','avatar','persona'] as const).map(key => <label key={key} className={key==='persona'?'span':''}>
        {fields[key]}
        <input required data-testid={'profile-'+key} dir="auto" maxLength={{name:80,avatar:12,persona:600}[key]}
          value={draft[key]} onChange={e=>change({[key]:e.target.value})}/>
      </label>)}
      {(['manager','skill','route'] as const).map(key => <label key={key}>
        {fields[key]}
        <select dir="ltr" data-testid={'profile-'+key} value={draft[key]} onChange={e=>change({[key]:e.target.value})}>
          {options[key].map(value=><option key={value} value={value}>{value}</option>)}
        </select>
      </label>)}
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
    </fieldset>}
    {error && <div role="alert" className="alert" data-testid="error">
      {error==='412' ? t('الملف اتغيّر. حمّل النسخة الجديدة وراجعها.','The profile changed. Reload and review the latest version.') :
        error==='400'||error==='409' ? t('راجع البيانات وتسلسل الإدارة والصلاحيات.','Check profile fields, reporting lines and permissions.') :
        t('تعذّر تأكيد العملية. حدّث قبل إعادة المحاولة.','Could not confirm the operation. Refresh before retrying.')}
      <button type="button" onClick={reset}>{t('تجاهل التعديلات وتحديث','Discard edits and refresh')}</button>
    </div>}
    <footer>
      {review && <button type="button" disabled={busy} onClick={()=>{show(undefined);fail('')}}>{t('رجوع','Back')}</button>}
      <button type="submit" className="primary" disabled={busy||error==='412'} data-testid={review?'profile-save':'profile-preview'}>
        {busy ? t('لحظة…','Working…') : review ? t('حفظ التغييرات','Save changes') : t('معاينة','Preview changes')}
      </button>
    </footer>
  </form>
}
