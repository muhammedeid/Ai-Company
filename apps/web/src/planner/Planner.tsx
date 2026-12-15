import {useEffect,useRef,useState} from 'react'
import type {Client,PlanPreview,PlanRequest,PlanTask} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import type {Directory} from '../employees/profiles'
import {Icon} from '../dashboard/icons'
import './planner.css'

type Props={
  t:Translate; client:Client; busy:boolean; wait:(value:boolean)=>void
  saved:(id:string)=>void; board:()=>void;first:(id:string)=>void
}
type Draft=Omit<PlanRequest,'lang'>
type Review=PlanPreview & {request:PlanRequest; directory:Directory}
const initial:Draft={id:'',brief:'',strategy:'balanced',mode:'hybrid',ai:false,consent:false}
const safeModel=(value:string)=>!value||(
  value.length<=100 && /^[A-Za-z0-9][A-Za-z0-9._:/-]*(?: [A-Za-z0-9._:/-]+)*$/.test(value)
  && !/(\.\.|\/\/|^[a-f0-9]{32,}$|(?:^|\/)(?:sk-|ghp_|github_pat_|xox[baprs]-|AIza|AKIA))/i.test(value)
)

function Skyline() {
  return <svg className="skyline" viewBox="0 0 342 170" fill="none" aria-hidden="true">
    <circle cx="205" cy="101" r="76" fill="#ffce80"/>
    <g stroke="#9ff9dc" opacity=".48">
      <circle cx="205" cy="101" r="90"/>
      <circle cx="205" cy="101" r="99" strokeDasharray="2 6"/>
      <path d="M28 70h56m-40-8h19m218-25h39m-30-7h11"/>
    </g>
    <g fill="#247373">
      <path d="M25 170v-49h37V88h32v82M235 170v-59h25V92h45v78"/>
    </g>
    <g stroke="#7ae1ca" strokeLinejoin="round" strokeWidth="1.4">
      {[[71,104,54],[155,52,116],[246,98,65]].map(([x,y,h],i)=>
        <g key={x} transform={`translate(${x} ${y})`}>
          <path d={`M0 0l36 -16L73 0v${h+12}H0Z`} fill="#163946"/>
          <path d={`M0 0l36 16L73 0M36 16v${h}`} fill="#51c7ac"/>
          <path d="M0 0l36 -16L73 0 36 16Z" fill="#c1f7da"/>
          {Array.from({length:i===1?9:5},(_,n)=>
            <path key={n} d={`M5 ${12+n*11}l25 11m12 0 25-11`} stroke={n%3===0?'#fac780':'#52abac'} strokeWidth="3"/>)}
        </g>)}
      <path d="M191 52V12l23 7-23 8" fill="#10625e"/>
      <path d="M6 97l43-18 27 8 60-55m-13-1 14-1-1 14" stroke="#ebfff7" strokeWidth="2.5"/>
    </g>
    <circle cx="49" cy="79" r="4" fill="#ffce80"/>
  </svg>
}

export function Planner({client,t,busy,wait,saved,board,first}:Props) {
  const [draft,write]=useState(initial)
  const [review,show]=useState<Review>()
  const [approved,approve]=useState(false)
  const [error,fail]=useState('')
  const [done,finish]=useState('')
  const [working,work]=useState(false)
  const heading=useRef<HTMLHeadingElement>(null)
  const phase=done?'done':review?'review':'draft'
  useEffect(()=>{heading.current?.focus()},[phase])
  const strategies={
    economy:t('اقتصادي','Economy'),balanced:t('متوازن','Balanced'),
    quality:t('أعلى جودة','Quality'),custom:t('تفضيلات الموظفين','Employee defaults')
  }
  const modes={
    hybrid:t('هجين','Hybrid'),auto:t('تلقائي','Automatic'),manual:t('يدوي','Manual')
  }
  const hints={
    hybrid:t('راجع اقتراحات التوزيع وعدّلها.','Adjust suggested assignments before saving.'),
    manual:t('اختار مسؤول لكل مهمة بنفسك.','Choose each task owner yourself.'),
    auto:t('التوزيع وعدد المهام ثابتين. تقدر تعدّل التفاصيل.','Assignments and task count are fixed. Details stay editable.')
  }
  const locked=draft.mode==='auto'
  const issues:Record<string,string>={
    '400':t('راجع الحقول والتبعيات وصيغة النموذج.','Check the fields, dependencies and model ID.'),
    '409':t('راجع معرّف المشروع وحدّث المعاينة.','Check the project ID and generate a fresh preview.'),
    '412':t('البيانات اتغيّرت. اعمل معاينة جديدة.','Data changed. Generate a new preview.'),
    '502':t('ماوصلتش خطة صالحة من Claude. راجع تسجيل الدخول وإعدادات CLI أو جرّب التخطيط المحلي.','No valid plan from Claude. Check your CLI login and settings or try local planning.'),
    '503':t('الخدمة غير متاحة. تقدر تجرّب التخطيط المحلي.','Service unavailable. Try local planning.')
  }
  function change(patch:Partial<Draft>){
    fail('')
    write({...draft,consent:false,...patch})
  }
  function revise(tasks:PlanTask[]){
    if(!review)return
    show({...review,tasks})
    approve(false)
    fail('')
  }
  function remove(index:number) {
    if(!review||locked)return
    revise(review.tasks.filter((_,i)=>i!==index).map(task=>({
      ...task,after:task.after.filter(i=>i!==index).map(i=>i>index?i-1:i)
    })))
  }
  async function submit(){
    if(busy||working||done||review&&!approved||!review&&draft.ai&&!draft.consent)return
    wait(true)
    work(true)
    fail('')
    try {
      if(!client.planner||!client.profiles)throw Error('503')
      if(review) {
        const {request,revision,tasks}=review
        const result=await client.planner.commit({...request,revision,tasks,approved:true})
        finish(result.id)
        saved(result.id)
      } else {
        const request:PlanRequest={...draft,brief:draft.brief.trim(),lang:t('ar','en')==='ar'?'ar':'en'}
        const directory=await client.profiles.list()
        const plan=await client.planner.preview(request)
        show({...plan,directory,request})
      }
    } catch(e) {fail(e instanceof Error?e.message:'network')}
    finally {approve(false);write(old=>({...old,consent:false}));work(false);wait(false)}
  }
  const alert=error&&<div className="alert" role="alert" data-testid="planner-error">
    {issues[error]??(review?t('تعذّر تأكيد الحفظ. راجع اللوحة قبل المحاولة تاني.','Save unconfirmed. Check the board before retrying.'):
      t('تعذّرت المعاينة. راجع الاتصال وإعدادات التخطيط.','Preview failed. Check your connection and planning settings.'))}
  </div>
  const complete=review?.tasks.every(task=>task.title.trim()&&task.reason.trim()&&task.acceptance.trim()
    &&review.directory.profiles.some(p=>p.active&&p.id===task.owner)
    &&review.directory.routes.includes(task.route)&&safeModel(task.modelId))
  return <section className="planner">
    <div className="plan-banner">
      <div>
        <small>{done?t('تم الاعتماد','Approved'):review?t('٠٢ / المراجعة','02 / Review'):t('٠١ / التخطيط','01 / Planning')}</small>
        <h2 tabIndex={-1} ref={heading}>{done?t('المشروع جاهز على اللوحة','Project added to the board'):
          review?t('راجع المهام قبل الاعتماد','Review the assignments'):t('إيه هدف المشروع؟','What should the team deliver?')}</h2>
        <p>{done?t('المهام محفوظة. التنفيذ لسه ما بدأش.','Tasks are saved. Execution has not started.'):
          review?<bdi>{review.request.brief}</bdi>:t('اكتب النتيجة المطلوبة وحدّد طريقة توزيع المهام. هتراجع الخطة قبل الحفظ.','Describe the outcome and choose how to assign the work. Review the plan before saving.')}</p>
      </div>
      <Skyline/>
    </div>
    {done?<article className="plan-actions" data-testid="planner-success" role="status">
      <strong><bdi>{done}</bdi></strong>
      <button onClick={()=>{finish('');show(undefined);write(initial)}}>{t('خطة جديدة','Plan another project')}</button>
      <button className="primary" disabled={busy} data-testid="planner-first" onClick={()=>first(done)}>{t('فتح أول مهمة جاهزة','Open first ready task')}</button>
      <button disabled={busy} data-testid="planner-board" onClick={board}><Icon name="board"/>{t('فتح اللوحة','Open board')}</button>
    </article>:<form autoComplete="off" onSubmit={e=>{e.preventDefault();void submit()}}>
      <fieldset disabled={busy||working}>
        {!review?<article className="plan-form">
          <label>{t('معرّف المشروع','Project ID')}
            <input data-testid="planner-id" dir="ltr" placeholder="mobile-launch" required pattern={'[a-z][a-z0-9\\x2d]{0,47}'} maxLength={48}
              value={draft.id} onChange={e=>change({id:e.target.value})}/>
            <small>{t('ابدأ بحرف إنجليزي صغير. مسموح بأرقام وشرطات.','Start with a lowercase letter. Use lowercase letters, numbers and hyphens.')}</small>
          </label>
          <label>{t('وصف المشروع','Project brief')}
            <textarea required rows={3} dir="auto" data-testid="planner-brief" maxLength={600}
              placeholder={t('مثال: إطلاق تطبيق حجز بالعربي والإنجليزي مع تأكيد بالبريد.','Launch a bilingual booking app with email confirmations.')}
              value={draft.brief} onChange={e=>change({brief:e.target.value.replace(/[\r\n]+/g,' ')})}/>
            <small dir="ltr">{draft.brief.length} / 600</small>
          </label>
          {!draft.brief&&<div className="plan-examples">
            <small>{t('جرّب وصف جاهز','Start with an example')}</small>
            {[
              ['CI/CD',t('جهز Pipeline على Azure DevOps لبناء تطبيق .NET واختباره وتجهيز خطة نشر على IIS مع خطوات الرجوع.','Prepare an Azure DevOps pipeline for a .NET app with tests and an IIS rollout and rollback plan.')],
              ['Dashboard',t('اعمل لوحة متابعة لنتائج البناء على الويب مع API وفلترة بالمشروع والتاريخ.','Build a web dashboard and API for build results with project and date filters.')],
              [t('موبايل','Mobile'),t('تطبيق موبايل لحجز المواعيد بالعربي والإنجليزي مع API لتأكيد الحجز.','Build a bilingual mobile booking app with an API to confirm reservations.')]
            ].map(([label,brief])=><button type="button" key={label} onClick={()=>change({brief})}>{label}</button>)}
          </div>}
          <div className="plan-pair">
            <label>{t('اختيار النماذج','Model strategy')}
              <select data-testid="planner-strategy" value={draft.strategy} onChange={e=>change({strategy:e.target.value as Draft['strategy']})}>
                {Object.entries(strategies).map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select>
              <small>{t('الاختيار ده للمهام بعد التخطيط.','Applies to task assignments after planning.')}</small>
            </label>
            <label>{t('توزيع المهام','Assignment mode')}
              <select data-testid="planner-mode" value={draft.mode} onChange={e=>change({mode:e.target.value as Draft['mode']})}>
                {Object.entries(modes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select>
              <small>{hints[draft.mode]}</small>
            </label>
          </div>
          <div className="plan-note">
            <label><input type="checkbox" data-testid="planner-ai" checked={draft.ai} onChange={e=>change({ai:e.target.checked})}/>
              {t('استخدم Claude Sonnet للتخطيط','Plan with Claude Sonnet')}</label>
            {draft.ai?<label><input type="checkbox" data-testid="planner-consent" checked={draft.consent} onChange={e=>change({consent:e.target.checked})}/>
              {t('موافق على إرسال الوصف واللغة وتخصصات الفريق المتاحة مرة واحدة من حسابي. راجعت حدود الاستخدام وعطّلت الاستخدام الإضافي.','Send the brief, language and available role IDs once through my account. I checked the quota and disabled extra usage.')}</label>:
              <p>{t('التخطيط محلي من غير اتصال بمزوّد.','Planning stays local. No provider calls.')}</p>}
          </div>
          {alert}
          <button className="primary" data-testid="planner-preview" disabled={!draft.id||!draft.brief.trim()||draft.ai&&!draft.consent}>
            {working?t('جاري إعداد الخطة…','Preparing plan…'):t('معاينة الخطة','Preview plan')}</button>
        </article>:<>
          <div className="plan-actions">
            <strong><bdi>{review.request.id}</bdi> · {review.tasks.length} {t('مهام','tasks')}</strong>
            <span>{strategies[draft.strategy]} · {modes[draft.mode]}</span>
            <button type="button" data-testid="planner-edit" onClick={()=>{show(undefined);approve(false);fail('')}}>
              {t('رجوع وحذف المعاينة','Discard preview and edit brief')}</button>
          </div>
          {review.questions.length>0&&<div className="plan-note">
            <h3>{t('أسئلة للمراجعة','Questions to consider')}</h3>
            {review.questions.map((q,i)=><p dir="auto" key={i}>{q}</p>)}
          </div>}
          {review.tasks.map((task,index)=><TaskEditor key={index} {...{task,index,t,locked}} defaults={draft.strategy==='custom'} directory={review.directory}
            tasks={review.tasks} remove={()=>remove(index)}
            edit={patch=>revise(review.tasks.map((row,i)=>index===i?{...row,...patch}:row))}/>)}
          {!locked&&review.tasks.length<16&&<button data-testid="planner-add" type="button" onClick={()=>revise([...review.tasks,
            {title:'',owner:'',route:'',modelId:'',reason:'',acceptance:'',after:[]}])}><Icon name="plus"/>{t('إضافة مهمة','Add task')}</button>}
          <article className="plan-form">
            <label className="plan-check"><input type="checkbox" checked={approved} disabled={!complete} data-testid="planner-approve" onChange={e=>approve(e.target.checked)}/>
              {t('راجعت الخطة وموافق على إضافة المهام للوحة من غير تنفيذ.','I approve adding these tasks to the board without running them.')}</label>
            {!complete&&<p>{t('كمّل الحقول واختار مسؤول نشط ومسار لكل مهمة.','Complete every task and select an active owner and route.')}</p>}
            {alert}
            <button className="primary" data-testid="planner-commit" disabled={!complete||!approved}>
              {working?t('جاري الحفظ…','Saving…'):t('حفظ المشروع','Save project')}</button>
          </article>
        </>}
      </fieldset>
    </form>}
  </section>
}

type EditorProps={
  t:Translate; task:PlanTask; index:number; tasks:PlanTask[]
  directory:Directory; locked:boolean; defaults:boolean
  edit:(patch:Partial<PlanTask>)=>void; remove:()=>void
}
function TaskEditor({task,index,t,tasks,directory,locked,defaults,edit,remove}:EditorProps){
  const {profiles,routes,models}=directory
  const owner=profiles.find(p=>p.id===task.owner)
  const fields={title:t('المهمة','Task'),acceptance:t('معيار القبول','Acceptance criteria'),reason:t('سبب الاختيار','Assignment rationale')}
  function field(key:keyof typeof fields) {
    return <label>{fields[key]}
      <input required maxLength={220} data-testid={'planner-'+key+'-'+index} dir="auto"
        value={task[key]} onChange={e=>edit({[key]:e.target.value})}/>
    </label>
  }
  return <article className="plan-form" data-testid={'planner-task-'+index}>
    <div className="plan-actions">
      <strong>{t('مهمة','Task')} {String(index+1).padStart(2,'0')}</strong>
      {locked?<small>{t('توزيع تلقائي','Automatic assignment')}</small>:
        tasks.length>1&&<button data-testid={'planner-remove-'+index} type="button" onClick={remove}>
          <Icon name="close"/>{t('إزالة من الخطة','Remove from plan')}</button>}
    </div>
    {field('title')}
    <div className="plan-trio">
      <label>{t('المسؤول','Owner')}
        <select required disabled={locked} data-testid={'planner-owner-'+index} value={task.owner} onChange={e=>{
          const p=profiles.find(person=>person.id===e.target.value)
          if(p)edit(defaults||!task.route?{owner:p.id,route:p.route,modelId:p.modelId}:{owner:p.id})
        }}>
          <option disabled value="">{t('اختار موظف','Choose employee')}</option>
          {profiles.filter(p=>p.active||p.id===task.owner).map(p=>
            <option key={p.id} value={p.id} disabled={!p.active}>{p.name} · {p.id}</option>)}
        </select>
      </label>
      <label>{t('المسار','Route')}
        <select required dir="ltr" data-testid={'planner-route-'+index} disabled={locked} value={task.route}
          onChange={e=>edit({route:e.target.value,modelId:owner?.route===e.target.value?owner.modelId:''})}>
          <option value="" disabled>{t('اختار مسار','Choose route')}</option>
          {routes.map(route=><option key={route}>{route}</option>)}
        </select>
      </label>
      <label>{t('النموذج','Model ID')}
        <input dir="ltr" maxLength={100} data-testid={'planner-model-'+index} disabled={locked} value={task.modelId}
          aria-invalid={!safeModel(task.modelId)} placeholder={models[task.route]||t('افتراضي','Default')} onChange={e=>edit({modelId:e.target.value})}/>
        {!safeModel(task.modelId)&&<small role="alert">{t('اكتب معرّف نموذج صالح من غير مفاتيح.','Use a valid model ID without credentials.')}</small>}
      </label>
    </div>
    {field('acceptance')}
    {field('reason')}
    {index>0&&<fieldset className="plan-links">
      <legend>{t('المهام المطلوبة قبلها','Prerequisites')}</legend>
      {tasks.slice(0,index).map((item,i)=><label className="plan-check" key={i}>
        <input type="checkbox" data-testid={'planner-after-'+index+'-'+i} checked={task.after.includes(i)}
          onChange={e=>edit({after:e.target.checked?[...task.after,i].sort((a,b)=>a-b):task.after.filter(n=>n!==i)})}/>
        <span>{i+1} · <bdi>{item.title}</bdi></span>
      </label>)}
    </fieldset>}
  </article>
}
