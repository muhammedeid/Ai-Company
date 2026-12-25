import {useEffect,useRef,useState} from 'react'
import type {Client,PlanPreview,PlanRequest,PlanTask} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import type {Directory} from '../employees/profiles'
import {Icon} from '../dashboard/icons'
import {suggestId} from '../home/summary.mjs'
import type {Provider} from '../Providers'
import {missing} from './connection.mjs'
import {PlanModelsForm,PlanProgress,PlanQuestions,PlanSummary,isRunning,modelName,planners,suggestModels,type PlanModels,type PlanSession} from './SmartPlan'
import './planner.css'

type Props={
  t:Translate; client:Client; busy:boolean; wait:(value:boolean)=>void
  saved:(id:string)=>void; board:()=>void;first:(id:string)=>void
  taken:string[]; template:()=>void
}
type Draft=Omit<PlanRequest,'lang'>
// `origin` says which task of the plan each row came from, through every edit. A row that the owner added has -1.
type Review=PlanPreview & {origin:number[]; request:PlanRequest; directory:Directory; providers?:Provider[]; session?:PlanSession}
const initial:Draft={id:'',brief:'',strategy:'balanced',mode:'hybrid',ai:false,consent:false}
const safeModel=(value:string)=>!value||(
  value.length<=100 && /^[A-Za-z0-9][A-Za-z0-9._:/-]*(?: [A-Za-z0-9._:/-]+)*$/.test(value)
  && !/(\.\.|\/\/|^[a-f0-9]{32,}$|(?:^|\/)(?:sk-|ghp_|github_pat_|xox[baprs]-|AIza|AKIA))/i.test(value)
)

export function Planner({client,t,busy,wait,saved,board,first,taken,template}:Props) {
  const fresh=()=>({...initial,id:suggestId(taken)})
  const [draft,write]=useState(fresh)
  const [review,show]=useState<Review>()
  const [approved,approve]=useState(false)
  const [error,fail]=useState('')
  const [done,finish]=useState('')
  const [working,work]=useState(false)
  const [session,follow]=useState<PlanSession>()
  const [list,offer]=useState<string[]>([])
  const [picked,choose]=useState<PlanModels>({plan:'',review:''})
  const [edited,edit]=useState(false)
  const stopped=useRef('')
  const heading=useRef<HTMLHeadingElement>(null)
  const service=client.planner?.session
  const smart=draft.ai&&!!service
  const active=!done&&!review&&session&&session.phase!=='idle'?session:undefined
  const phase=done?'done':review?'review':active?active.phase==='questions'?'questions':'working':'draft'
  // An idea that is still being planned continues here after leaving the screen.
  useEffect(()=>{
    let live=true
    void client.providers?.(false).then(({providers})=>{
      const found=planners(providers)
      if(live&&service&&found.length){offer(found);choose(suggestModels(found));write(old=>({...old,ai:true}))}
    },()=>{})
    void service?.read().then(s=>{if(live&&s.phase!=='idle')void receive(s)},()=>{})
    return ()=>{live=false}
  },[])
  useEffect(()=>{
    if(!service||!isRunning(session))return
    const timer=setTimeout(()=>{void service.read().then(receive,()=>follow(old=>old&&{...old}))},1500)
    return ()=>clearTimeout(timer)
  },[session])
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
  const [material,supply]=useState('')
  // Only Claude reads source material, so the other models leave the choice while there is any.
  const offered=material.trim()?list.filter(m=>!m.includes(':')):list
  const models=offered.includes(picked.plan)&&offered.includes(picked.review)?picked:suggestModels(offered)
  const [liked,like]=useState<string[]>([])
  const [refused,refuse]=useState(false)
  const extra=material.trim()?' والمواد':''
  const locked=draft.mode==='auto'
  const issues:Record<string,string>={
    '400':t('راجع الحقول والتبعيات وصيغة النموذج.','Check the fields, dependencies and model ID.'),
    '409':t('راجع معرّف المشروع وحدّث المعاينة.','Check the project ID and generate a fresh preview.'),
    '412':t('البيانات اتغيّرت. اعمل معاينة جديدة.','Data changed. Generate a new preview.'),
    moved:t('اللوحة اتغيّرت وإنت بتراجع. خطتك وتعديلاتك موجودة. وافق تاني واحفظ.','The board changed while you were reviewing. Your plan and edits are still here. Approve again and save.'),
    replaced:t('الخطة اتغيّرت من نافذة تانية. دي النسخة الجديدة، راجعها قبل الحفظ.','The plan was changed in another window. This is the new version. Review it before saving.'),
    lost:t('المكتب نسي جلسة التخطيط دي، غالبًا لأنه اتقفل. انسخ اللي محتاجه وابدأ التخطيط من جديد.','The Office no longer has this planning session, usually after a restart. Copy what you need and plan again.'),
    '503':t('الخدمة غير متاحة. جرّب التقسيم السريع.','Service unavailable. Try the quick split.')
  }
  async function load(file?:File){
    if(!file)return
    const text=file.size>80000?'':await file.text().catch(()=>'')
    refuse(!text.trim()||text.length>20000||/[\0\uFFFD]/.test(text))
    if(text.trim()&&text.length<=20000&&!/[\0\uFFFD]/.test(text)){supply(text);change({})}
  }
  function change(patch:Partial<Draft>){
    fail('')
    write({...draft,consent:false,...patch})
  }
  function revise(tasks:PlanTask[],origin=review?.origin??[]){
    if(!review)return
    show({...review,tasks,origin})
    edit(true)
    approve(false)
    fail('')
  }
  function remove(index:number) {
    if(!review||locked)return
    revise(review.tasks.filter((_,i)=>i!==index).map(task=>({
      ...task,after:task.after.filter(i=>i!==index).map(i=>i>index?i-1:i)
    })),review.origin.filter((_,i)=>i!==index))
  }
  async function receive(next:PlanSession){
    // A reply that was on its way when the owner stopped must not bring the session back.
    if(next.ticket&&next.ticket===stopped.current)return
    follow(next)
    if(next.request){const {ai:_a,consent:_c,lang:_l,...old}=next.request;write(d=>({...d,...old,ai:true,consent:false}))}
    if(next.phase!=='ready'||!next.plan||!client.profiles)return
    try{
      const directory=await client.profiles.list()
      const providers=await client.providers?.(false).then(result=>result.providers,()=>undefined)
      const tasks=ready(next,providers)
      if(next.ticket===stopped.current)return
      edit(false)
      like(next.chosen??[])
      show({...next.plan,tasks,origin:tasks.map((_,i)=>i),directory,request:next.request,providers,session:next})
      approve(false)
    }catch(e){fail(e instanceof Error?e.message:'network')}
  }
  // Move tasks to connected models at once. The owner still sees and can change each one.
  function ready({plan,request}:PlanSession,providers?:Provider[]){
    const fixes=providers&&request.mode!=='auto'?missing(plan!.tasks,providers):[]
    return plan!.tasks.map((task,index)=>({...task,...fixes.find(row=>row.index===index)?.fix}))
  }
  // The decision can change who may do a task. A model that the owner picked by hand stays, and so do the other edits.
  function decide(call:'topics'|'path',on:boolean){
    const old=review
    if(!old?.session||!service)return
    void drive(async()=>{
      const next=await service[call](old.session!.ticket,on)
      const before=ready(old.session!,old.providers),after=ready(next,old.providers)
      follow(next)
      approve(false)
      const tasks=old.tasks.map((task,n)=>{
        const i=old.origin[n]
        return i>=0&&task.route===before[i].route&&task.modelId===before[i].modelId?{...task,route:after[i].route,modelId:after[i].modelId}:task
      })
      show({...old,revision:next.plan!.revision,session:next,tasks})
      return undefined
    })
  }
  async function drive(action:()=>Promise<PlanSession|undefined>|undefined){
    if(busy||working)return
    work(true)
    fail('')
    try{const next=await action();if(next)await receive(next)}
    catch(e){
      fail(e instanceof Error?e.message:'network')
      // The step may already have moved on.
      await service?.read().then(receive,()=>{})
    }
    finally{work(false)}
  }
  function leave(){
    if(busy||working)return
    const ticket=session?.ticket
    stopped.current=ticket??''
    follow(undefined);show(undefined);approve(false);fail('')
    if(ticket&&service)void drive(async()=>{
      // Still running on the Office when the stop did not arrive, so it has to come back into view.
      try{return await service.drop(ticket)}catch(e){stopped.current='';throw e}
    })
  }
  function again(){
    const ticket=session?.ticket
    if(!ticket||!service)return
    void drive(async()=>{const next=await service.again(ticket);show(undefined);return next})
  }
  async function submit(){
    if(busy||working||done||review&&!approved||!review&&draft.ai&&!draft.consent)return
    if(!review&&smart&&service){
      const body={...draft,brief:draft.brief.trim(),lang:t('ar','en')==='ar'?'ar' as const:'en' as const,models,...(material.trim()?{material}:{})}
      return drive(()=>service.start(body))
    }
    wait(true)
    work(true)
    fail('')
    try {
      if(!client.planner||!client.profiles)throw Error('503')
      if(review) {
        const {request,revision,tasks}=review
        const result=await client.planner.commit({...request,revision,tasks,approved:true,...(review.session?{session:review.session.ticket,...(review.session.examples?.length?{examples:liked}:{})}:{})})
        follow(undefined)
        supply('')
        finish(result.id)
        saved(result.id)
      } else {
        const request:PlanRequest={...draft,brief:draft.brief.trim(),lang:t('ar','en')==='ar'?'ar':'en'}
        const directory=await client.profiles.list()
        const plan=await client.planner.preview(request)
        // A failed status read only hides the connection note.
        const providers=await client.providers?.(false).then(result=>result.providers,()=>undefined)
        show({...plan,origin:plan.tasks.map((_,i)=>i),directory,request,providers})
      }
    } catch(e) {
      const code=e instanceof Error?e.message:'network'
      fail(code)
      // The board moved on. Keep the paid plan and the edits, and ask for approval of the current state.
      if(code==='412'&&review?.session&&service){
        const next=await service.read().catch(()=>undefined)
        if(next?.phase==='ready'&&next.plan&&next.ticket===review.session.ticket){show({...review,revision:next.plan.revision,session:next});fail('moved')}
        // The plan was changed from another window, or the Office restarted and forgot it.
        else if(next&&next.phase!=='idle'){show(undefined);void receive(next);fail('replaced')}
        else if(next)fail('lost')
      }
    }
    finally {approve(false);write(old=>({...old,consent:false}));work(false);wait(false)}
  }
  const alert=error&&<div className="alert" role="alert" data-testid="planner-error">
    {issues[error]??(review?t('تعذّر تأكيد الحفظ. راجع اللوحة قبل المحاولة تاني.','Save unconfirmed. Check the board before retrying.'):
      t('تعذّرت المعاينة. راجع الاتصال وإعدادات التخطيط.','Preview failed. Check your connection and planning settings.'))}
  </div>
  const complete=review?.tasks.every(task=>task.title.trim()&&task.reason.trim()&&task.acceptance.trim()
    &&review.directory.profiles.some(p=>p.active&&p.id===task.owner)
    &&review.directory.routes.includes(task.route)&&safeModel(task.modelId))
  const unready=review?.providers?missing(review.tasks,review.providers):[]
  const repairable=!locked&&unready.some(row=>row.fix)
  const connected=review?.providers?.some(row=>row.enabled&&row.models.length)
  function useConnected(){
    if(review)revise(review.tasks.map((task,index)=>({...task,...unready.find(row=>row.index===index)?.fix})))
  }
  return <section className="planner">
    <div className="plan-banner">
      <div>
        <small>{done?t('تم الاعتماد','Approved'):review?t('٠٢ / المراجعة','02 / Review'):t('٠١ / التخطيط','01 / Planning')}</small>
        <h2 tabIndex={-1} ref={heading}>{done?t('المشروع جاهز على اللوحة','Project added to the board'):
          review?t('راجع المهام قبل الاعتماد','Review the assignments'):active?active.phase==='questions'?t('محتاج رأيك قبل ما أقسّم الشغل','A few answers before the work is split'):
          active.phase==='failed'?t('التخطيط وقف','Planning stopped'):t('المنسق بيخطط لفكرتك','The orchestrator is planning your idea'):t('إيه هدف المشروع؟','What should the team deliver?')}</h2>
        <p>{done?t('المهام محفوظة. التنفيذ لسه ما بدأش.','Tasks are saved. Execution has not started.'):
          review?<bdi>{review.request.brief}</bdi>:active?<bdi>{active.request.brief}</bdi>:t('اكتب النتيجة المطلوبة وحدّد طريقة توزيع المهام. هتراجع الخطة قبل الحفظ.','Describe the outcome and choose how to assign the work. Review the plan before saving.')}</p>
      </div>
    </div>
    {done?<article className="plan-actions" data-testid="planner-success" role="status">
      <strong><bdi>{done}</bdi></strong>
      <button onClick={()=>{finish('');show(undefined);write(fresh())}}>{t('خطة جديدة','Plan another project')}</button>
      <button className="primary" disabled={busy} data-testid="planner-first" onClick={()=>first(done)}>{t('فتح أول مهمة جاهزة','Open first ready task')}</button>
      <button disabled={busy} data-testid="planner-board" onClick={board}><Icon name="board"/>{t('فتح اللوحة','Open board')}</button>
    </article>:active?<>
      {alert}
      {active.phase==='questions'?<PlanQuestions key={active.ticket} s={active} t={t} busy={busy||working} stop={leave} send={answers=>void drive(()=>service?.answer(active.ticket,answers))}/>:
        <PlanProgress s={active} t={t} busy={busy||working} again={again} stop={leave} open={()=>void drive(async()=>service?.read())}/>}
    </>:<form autoComplete="off" onSubmit={e=>{e.preventDefault();void submit()}}>
      <fieldset disabled={busy||working}>
        {!review?<article className="plan-form">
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
          {smart&&<details className="plan-options" data-testid="planner-material-box"><summary>{t('مواد المشروع (اختياري)','Source material (optional)')}{material.trim()&&<span>&nbsp;· <bdi>{material.length}</bdi> {t('حرف','characters')}</span>}</summary>
            <label>{t('الصق هنا محتوى حقيقي للمشروع، زي سيرة ذاتية أو وصف منتج أو نصوص موقع قديم','Paste real content for the project, such as a CV, a product description or the text of an old site')}
              <textarea rows={8} dir="auto" data-testid="planner-material" maxLength={20000} value={material} onChange={e=>{supply(e.target.value);refuse(false);change({})}}/>
              <small dir="ltr">{material.length} / 20000</small></label>
            <label>{t('أو اختار ملف نصي ‎.txt أو ‎.md','Or choose a .txt or .md file')}
              <input type="file" accept=".txt,.md,text/plain,text/markdown" data-testid="planner-material-file" onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/></label>
            {refused&&<p role="alert">{t('الملف لازم يكون نص لحد 20000 حرف. لو عندك PDF أو Word، انسخ النص منه والصقه.','The file must be text of up to 20,000 characters. For a PDF or Word file, copy its text and paste it.')}</p>}
            <small>{t('بيتبعت مع الوصف للي بيخططوا، وبيقراه Claude في الورشة. النص نفسه بيتحفظ في فولدر المشروع على جهازك بس. الخطة ممكن تلخّص حاجات منه، فراجعها قبل الحفظ. شيل منه أي حاجة مش عايزها توصل للموديل.','It is sent with the brief to the planners, and Claude reads it in the workshop. The text itself is kept only in the project folder on this computer. The plan may summarize parts of it, so read the plan before you save it. Remove anything you do not want a model to read.')}</small>
          </details>}
          <label>{t('معرّف المشروع','Project ID')}
            <input data-testid="planner-id" dir="ltr" placeholder="mobile-launch" required pattern={'[a-z][a-z0-9\\x2d]{0,47}'} maxLength={48}
              value={draft.id} onChange={e=>change({id:e.target.value})}/>
            <small>{t('اسم قصير ثابت للملفات. سيبه زي ما هو أو اكتب اسم بالإنجليزي.','A short permanent name for files. Keep it or enter lowercase letters, numbers and hyphens.')}</small>
          </label>
          <details className="plan-options"><summary>{t('خيارات التوزيع والنماذج','Assignment and model options')} · {strategies[draft.strategy]} · {modes[draft.mode]}</summary>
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
          </details>
          <fieldset className="plan-choice plan-ways">
            <legend>{t('طريقة التخطيط','How to plan')}</legend>
            <label className="plan-check"><input type="radio" name="way" data-testid="planner-ai" disabled={!list.length} checked={smart} onChange={()=>change({ai:true})}/>
              <span><b>{t('تخطيط ذكي','Smart plan')}</b><small>{list.length?t('المنسق يفهم الفكرة ويسألك لو محتاج، ويختار التقنية ويقسّم الشغل، ومراجع مستقل يراجع الخطة.',
                'The orchestrator reads the idea, asks if it needs to, chooses the technology and splits the work. An independent reviewer checks the plan.'):
                t('محتاج Claude أو Antigravity أو موديل محلي متصل. وصّله من الإعدادات.','Needs Claude, Antigravity or a local model. Connect one in Settings.')}</small></span></label>
            <label className="plan-check"><input type="radio" name="way" data-testid="planner-quick" checked={!smart} onChange={()=>change({ai:false})}/>
              <span><b>{t('تقسيم سريع من غير AI','Quick split without AI')}</b><small>{t('بيدوّر على كلمات في الوصف بس. بداية بسيطة محتاجة تعديل منك، ومفيش حاجة بتتبعت.','Only looks for words in the brief. A rough start that you adjust. Nothing is sent.')}</small></span></label>
          </fieldset>
          {smart&&<div className="plan-note">
            {!!material.trim()&&<small data-testid="planner-material-claude">{offered.length?t('مواد المشروع بيقراها Claude بس، فالتخطيط والمراجعة هنا عليه.','Only Claude reads source material, so it plans and checks here.'):t('مواد المشروع بيقراها Claude بس، وهو مش متصل. وصّله من الإعدادات أو شيل المواد.','Only Claude reads source material, and it is not connected. Connect it in Settings or remove the material.')}</small>}
            <PlanModelsForm t={t} list={offered} value={models} limit={session?.limit??6} change={value=>{choose(value);change({})}}/>
            <label><input type="checkbox" data-testid="planner-consent" checked={draft.consent} onChange={e=>change({consent:e.target.checked})}/>
              <span>{models.plan===models.review?
                t('موافق أبعت الوصف'+extra+' وأسماء شغل عاجبني'+' وإجاباتي لـ'+modelName(models.plan,t)+' من حسابي في حدود العدد ده.','I agree to send the brief'+(material.trim()?', the source material':'')+', the names and notes of work I like, and my answers to '+modelName(models.plan,t)+' through my account, within this limit.'):
                t('موافق أبعت الوصف'+extra+' وأسماء شغل عاجبني'+' وإجاباتي لـ'+modelName(models.plan,t)+' و'+modelName(models.review,t)+' من حسابي في حدود العدد ده.','I agree to send the brief'+(material.trim()?', the source material':'')+', the names and notes of work I like, and my answers to '+modelName(models.plan,t)+' and '+modelName(models.review,t)+' through my account, within this limit.')}</span></label>
          </div>}
          {alert}
          <button className="primary" data-testid="planner-preview" disabled={!draft.id||!draft.brief.trim()||smart&&(!draft.consent||!offered.length)}>
            {working?t('جاري إعداد الخطة…','Preparing plan…'):smart?t('ابدأ التخطيط','Start planning'):t('معاينة الخطة','Preview plan')}</button>
          <button type="button" className="plan-template" data-testid="new-project" onClick={template}>{t('أو ابدأ من قالب ثابت','Or start from a fixed template')}</button>
        </article>:<>
          <div className="plan-actions">
            <strong><bdi>{review.request.id}</bdi> · {review.tasks.length} {t('مهام','tasks')}</strong>
            <span>{strategies[draft.strategy]} · {modes[draft.mode]}</span>
            {!!review.session?.material&&<span data-testid="planner-material-kept">{t('مواد المشروع: ','Source material: ')}<bdi>{review.session.material}</bdi> {t('حرف، هتتحفظ على جهازك','characters, kept on this computer')}</span>}
            <button type="button" data-testid="planner-edit" onClick={()=>{if(review.session)leave();else{show(undefined);approve(false);fail('')}}}>
              {t('رجوع وحذف المعاينة','Discard preview and edit brief')}</button>
          </div>
          {review.session&&<PlanSummary s={review.session} t={t} tasks={review.tasks} edited={edited} busy={busy||working} again={again} decide={decide} liked={liked} like={ids=>{like(ids);approve(false)}}/>}
          {review.questions.length>0&&<div className="plan-note">
            <h3>{t('أسئلة للمراجعة','Questions to consider')}</h3>
            {review.questions.map((q,i)=><p dir="auto" key={i}>{q}</p>)}
          </div>}
          {unready.length>0&&<div className="plan-note plan-connection" role="status" data-testid="planner-connection">
            <h3>{connected?t('مهام محتاجة AI مش جاهز','Some tasks need an AI that is not ready'):t('مفيش AI متصل في التشغيل ده','No AI is connected in this launch')}</h3>
            {connected&&<ul>{unready.map(row=><li key={row.index}>{t('مهمة','Task')} {row.index+1} · <bdi>{row.name}</bdi> · {row.connected?
              t('متصل بموديل تاني','connected with another model'):t('مش متصل','not connected')}</li>)}</ul>}
            <p>{connected?t('تقدر تحفظ الخطة كده. المهام دي مش هتبدأ من الغرفة قبل ما تختار موديل متاح.','You can still save. These tasks cannot start in a room until you choose an available model.'):
              t('تقدر تحفظ الخطة وتوصّل AI بعدين من الإعدادات.','You can save the plan and connect an AI later in Settings.')}</p>
            {repairable&&<button type="button" data-testid="planner-use-connected" onClick={useConnected}>{t('استخدم الموديلات المتصلة','Use connected models')}</button>}
          </div>}
          {review.tasks.map((task,index)=><TaskEditor key={index} compact={!!review.session} {...{task,index,t,locked}} defaults={draft.strategy==='custom'} directory={review.directory}
            tasks={review.tasks} remove={()=>remove(index)}
            edit={patch=>revise(review.tasks.map((row,i)=>index===i?{...row,...patch}:row))}/>)}
          {!locked&&review.tasks.length<16&&<button data-testid="planner-add" type="button" onClick={()=>revise([...review.tasks,
            {title:'',owner:'',route:'',modelId:'',reason:'',acceptance:'',after:[]}],[...review.origin,-1])}><Icon name="plus"/>{t('إضافة مهمة','Add task')}</button>}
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
  directory:Directory; locked:boolean; defaults:boolean; compact:boolean
  edit:(patch:Partial<PlanTask>)=>void; remove:()=>void
}
function TaskEditor({task,index,t,tasks,directory,locked,defaults,compact,edit,remove}:EditorProps){
  const {profiles,routes,models}=directory
  const owner=profiles.find(p=>p.id===task.owner)
  const fields={title:t('المهمة','Task'),acceptance:t('معيار القبول','Acceptance criteria'),reason:t('سبب الاختيار','Assignment rationale')}
  function field(key:keyof typeof fields) {
    return <label>{fields[key]}
      {key==='acceptance'?<textarea required rows={4} maxLength={600} data-testid={'planner-'+key+'-'+index} dir="auto"
        value={task[key]} onChange={e=>edit({[key]:e.target.value.replace(/[\r\n]+/g,' ')})}/>:
      <input required maxLength={220} data-testid={'planner-'+key+'-'+index} dir="auto"
        value={task[key]} onChange={e=>edit({[key]:e.target.value})}/>}
    </label>
  }
  const form=<>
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
  </>
  // A smart plan is read first and edited only where needed. A new task opens for writing.
  const [reading]=useState(compact&&!!task.title)
  return <article className="plan-form" data-testid={'planner-task-'+index}>
    {reading?<details className="plan-task"><summary><span><b><bdi>{index+1}</bdi>. <bdi>{task.title}</bdi></b>
      <small>{owner?<bdi>{owner.name} · {owner.id}</bdi>:t('من غير موظف','No employee')} · <bdi data-testid={'planner-maker-'+index}>{task.route.startsWith('google-')?'Antigravity':modelName(task.modelId||models[task.route]||'',t)}</bdi>{task.after.length>0&&<> · {t('بعد مهمة','After task')} {task.after.map(n=>n+1).join(t('، ',', '))}</>}</small>
      <span>{task.acceptance}</span>{task.reason&&<small>{t('ليه:','Why:')} {task.reason}</small>}</span><em>{t('تعديل','Edit')}</em></summary>{form}</details>:form}
  </article>
}
