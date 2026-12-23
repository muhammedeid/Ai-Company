import {useState} from 'react'
import type {Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import './mandate.css'

type Vote={role:string;provider?:string;verdict:string;finding:string}
export type Ask={task:string;owner:string;kind:string;folder:string;detail?:string}
type Entry={at:number;kind:string;task?:string;owner?:string;provider?:string;reason?:string;detail?:string;action?:string;from?:string[];by?:{role:string;provider?:string}[]}
export type MandateState={state:'none'|'active'|'paused'|'finished';reason?:string;phase?:string;offer:{scope:string;requests:number;days:number}
  limit?:number;used?:number;antigravity?:boolean;opus?:boolean;expires?:number;asks?:Ask[];answers?:{task:string;action:string}[];log?:Entry[]}
type Props={value:MandateState;items:{id:string;folder:string;votes:Vote[]}[];project:string;data:Snapshot;t:Translate;busy:boolean;occupied:boolean
  send:(body:object)=>Promise<boolean>;open:(task:string)=>void}

const decisions=['technology','access','database','operations','sensitive','code','criteria','evidence']
const vendor=(id='')=>!id||id==='saved'?'':id.startsWith('agy:')?'Antigravity':id==='instinct'?'Instinct':id==='owner'?'':'Claude '+id[0]!.toUpperCase()+id.slice(1)

export function Mandate({value,items,project,data,t,busy,occupied,send,open}:Props){
  const [requests,limit]=useState(value.offer.requests)
  const [antigravity,google]=useState(true)
  const [opus,strong]=useState(true)
  const [writing,write]=useState('')
  const [note,say]=useState('')
  const tasks=data.tasks.filter(x=>x.project===project)
  const title=(id?:string)=>tasks.find(x=>x.id===id)?.title??id??''
  const name=(id:string)=>id==='owner'?t('إنت','You'):id==='ci'?t('البناء','The build'):id==='inputs'?t('مهمة سابقة اتغيرت','An earlier task changed'):data.employees.find(e=>e.id===id)?.role??id
  const {state,used=0,asks=[],log=[]}=value
  const cap=value.limit??0
  const amounts=[10,20,30].map(n=><option key={n} value={n}>{n}</option>)
  const why:Record<string,[string,string]>={
    technology:[t('اختيار تقني للمشروع','A technology choice'),t('هيأثر على التكلفة والتشغيل بعد كده. اقرا الاختيار والبديل قبل ما تعتمده.','It affects cost and operations later. Read the choice and the alternative before you accept.')],
    access:[t('قرار أمان أو صلاحيات','A security or access decision'),t('مين يدخل وعلى إيه قرارك إنت.','Who can reach what is your decision.')],
    database:[t('قرار قاعدة بيانات','A database decision'),t('تغيير البيانات صعب يرجع. راجع خطوات الرجوع.','Data changes are hard to undo. Check the recovery steps.')],
    operations:[t('قرار تشغيل أو نشر','An operations decision'),t('ده مجالك، فرأيك أهم من رأي الموديل.','This is your field, so your view counts more than a model’s.')],
    sensitive:[t('مهمة فيها أمان أو دفع أو بيانات','It touches security, payments or data'),t('الأنواع دي مبتتعتمدش من غيرك.','These are never accepted without you.')],
    code:[t('كود اتراجع ومحدش شغّله','Reviewed code that nobody has run'),t('المراجعين قروه بس. اعتمده دلوقتي، أو استنى بناء ناجح على GitHub Actions والمنسق يعتمده.','Reviewers only read it. Accept it now, or wait for a passing GitHub Actions build and the orchestrator accepts it.')],
    criteria:[t('مهمة من غير معيار قبول','A task without acceptance criteria'),t('مفيش معيار يتقاس عليه، فالحكم ليك.','There is nothing to measure it against, so you decide.')],
    evidence:[t('مفيش مراجعة مسجلة','No recorded review'),t('اقرا الملفات قبل ما تعتمد.','Read the files before you accept.')],
    sql:[t('محتاجة اختبار قاعدة بيانات','Needs a database check'),t('القبول مقفول لحد ما الاختبار ينجح.','Accepting stays locked until the check passes.')],
    build:[t('البناء محتاجك','The build needs you'),t('ارفع النسخة الحالية أو راجع نتيجة GitHub Actions. المنسق مبيرفعش من غير إذنك.','Publish this revision or check the GitHub Actions result. The orchestrator never publishes without you.')],
    stuck:[t('المنسق وقف هنا','The orchestrator is stuck here'),t('جرّب كذا مرة ومعدتش. اكتب توجيه محدد وهو يبدأ محاولات جديدة.','It tried within its limit and did not pass. Write one specific instruction to start fresh attempts.')],
    uncertain:[t('طلب اتبعت ونتيجته مش معروفة','A request was sent and its outcome is unknown'),t('ممكن يكون اتحسب من حصتك. لو تعيده هيتحسب طلب جديد.','It may have counted against your quota. Trying again uses another request.')],
    held:[t('المهمة متوقفة لسبب تاني','The task is on hold'),t('افتحها وشوف السبب.','Open it to see the reason.')]
  }
  const paused:Record<string,string>={
    owner:t('إنت وقفته. مفيش طلبات بتتبعت.','You stopped it. Nothing is being sent.'),
    requests:t('الطلبات المتفق عليها خلصت. زوّدها لو عايزه يكمّل.','The agreed requests are used up. Add more to continue.'),
    scope:t('المهام أو وصف المشروع اتغيروا بعد موافقتك. راجعهم وكمّل لو موافق.','Tasks or the brief changed after you approved. Check them, then continue if you agree.'),
    restart:t('المكتب اتقفل واتفتح. المنسق مبيكملش لوحده بعدها.','The office restarted. The orchestrator does not continue on its own after that.'),
    expired:t('مدة التفويض خلصت. ابدأ تفويض جديد.','The mandate expired. Start a new one.'),
    provider:t('المزوّد مش متاح دلوقتي. جرّب كمان دقيقة.','The provider is unavailable. Try again in a minute.'),
    failures:t('تلات محاولات ورا بعض فشلوا. شوف السجل قبل ما تكمّل.','Three runs in a row failed. Read the log before you continue.'),
    changed:t('حاجة اتغيرت أثناء الشغل. راجع اللوحة وكمّل.','Something changed during the work. Check the board, then continue.')
  }
  const failed:Record<string,string>={provider:t('المزوّد مردّش','the provider did not answer'),repeat:t('نفس الخطوة فشلت مرتين','the same step failed twice'),
    revisions:t('التعديلات المسموحة خلصت','the allowed revisions are used'),dependencies:t('مهمة قبلها ناقصة','an earlier task is unfinished'),
    unchanged:t('رجّع نفس الملفات من غير تعديل','it returned the same files'),changed:t('المهمة اتغيرت أثناء الشغل','the task changed during the work'),
    capacity:t('في مهام مفتوحة كتير. اقفل واحدة الأول','too many tasks are open. Finish one first'),inactive:t('الموظف موقوف','the employee is suspended'),
    limit:t('المحتوى أكبر من المسموح','the content is too large'),unsafe:t('المحتوى فيه حاجة شكلها سرية','the content looks confidential'),storage:t('الحفظ على الجهاز فشل','saving on this host failed'),
    cooldown:t('المزوّد في فترة راحة','the provider is cooling down')}
  const unreadable=t('الرد جه بشكل مش مفهوم','the reply could not be read')
  function line(e:Entry){
    const who=e.owner?name(e.owner):''
    const ai=vendor(e.provider)
    const by=(e.by??[]).map(v=>name(v.role)+(vendor(v.provider)?' ('+vendor(v.provider)+')':'')).join('، ')
    const because=e.reason?failed[e.reason]??unreadable:''
    return ({
      start:t('وافقت على التفويض بحد ','You approved the mandate, up to ')+e.detail+t(' طلب',' requests'),
      resume:t('التفويض كمّل','The mandate continued'),extend:t('زوّدت الطلبات ','You added requests: ')+e.detail,
      draft:t('كلّف ','Assigned ')+who+(ai?t(' عن طريق ',' through ')+ai:t(' بالرد المحفوظ',' using the saved reply')),
      retry:t('إعادة محاولة مع ','Tried again with ')+who+(ai?' · '+ai:''),
      review:t('طلب مراجعة من ','Asked for a review by ')+by,
      revise:t('رجّعها لـ ','Sent back to ')+who+' · '+(e.from??[]).map(name).join('، ')+(e.detail==='approach'?t(' · وطلب طريقة مختلفة',' · and asked for a different approach'):''),
      accept:t('اعتمدها بعد موافقة ','Accepted it after approval by ')+by+(e.detail==='build'?t(' وبناء ناجح',' and a passing build'):''),
      ask:t('عرضها عليك: ','Brought to you: ')+(why[e.reason??'']?.[0]??e.reason),
      answer:e.action==='accept'?t('إنت اعتمدتها','You accepted it'):e.action==='retry'?t('إنت طلبت محاولة جديدة','You asked for another try'):t('إنت طلبت تعديل: ','You asked for a change: ')+(e.detail??''),
      dropped:t('ردك متطبقش لأن المهمة اتغيرت. راجعها تاني.','Your answer was not applied because the task changed. Check it again.'),
      build:t('بيتابع البناء على GitHub Actions','Watching the build on GitHub Actions'),
      built:e.reason==='passed'?t('البناء نجح','The build passed'):t('البناء فشل ','The build failed ')+(e.detail??''),
      blocked:t('مقدرش يبدأها: ','Could not start: ')+because,failed:t('محاولة فشلت: ','An attempt failed: ')+because,
      pause:t('وقف: ','Paused: ')+(paused[e.reason??'']??e.reason),finish:t('كل المهام خلصت','All tasks are done')
    } as Record<string,string>)[e.kind]??e.kind
  }
  const entry=(e:Entry,i:number)=><li key={i}><time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>
    <span>{e.task&&<><bdi>{title(e.task)}</bdi><br/></>}<span dir="auto">{line(e)}</span></span></li>
  const latest=[...log].reverse()
  const mark=(task:string)=>{write(writing===task?'':task);say('')}
  const correction=(task:string,folder:string)=>writing===task&&<form onSubmit={e=>{e.preventDefault();void send({action:'revise',task:task,folder:folder,note:note.replace(/\s+/g,' ').trim()}).then(ok=>{if(ok)mark(task)})}}>
      <label>{t('عايز إيه يتغيّر؟','What should change?')}<textarea dir="auto" maxLength={500} rows={3} value={note} data-testid={'ask-note-'+task} onChange={e=>say(e.target.value)}/></label>
      <button className="primary" disabled={busy||!note.trim()} data-testid={'ask-send-'+task}>{t('ابعت التعديل','Send the change')}</button>
    </form>
  const accepted=items.flatMap(item=>tasks.some(x=>x.id===item.id&&x.status==='done'&&x.result?.startsWith('Orchestrator accepted '+item.folder+' '))?[item]:[])
  const left=tasks.some(x=>x.status!=='done')
  const fresh=state==='none'||state==='paused'&&value.reason==='expired'||state==='finished'&&left

  if(fresh)return !left?null:<section className="mandate" data-testid="mandate" data-state="none">
    <h3>{t('سيب المنسق يكمّل المشروع','Let the orchestrator run this project')}</h3>
    <p>{value.reason==='expired'?paused.expired:t('توافق مرة واحدة، وهو يوزّع الشغل ويراجعه ويصلّحه، ويرجعلك في القرارات المهمة بس.','Approve once. It assigns, reviews and fixes the work, and returns to you only for important decisions.')}</p>
    <dl>
      <div><dt>{t('يقرر لوحده','It decides')}</dt><dd>{t('الترتيب والموظف والموديل، والمراجعة والتعديل، وقبول المستندات اللي مراجع مستقل وافق عليها.','Order, employee and model, reviews and revisions, and accepting documents that an independent reviewer approved.')}</dd></div>
      <div><dt>{t('يرجعلك فيه','It asks you')}</dt><dd>{t('اختيار التقنية، الأمان والصلاحيات والدفع والبيانات، والكود اللي مالوش بناء ناجح.','Technology, security, access, payments and data, and code without a passing build.')}</dd></div>
      <div><dt>{t('ميعملوش أبدًا','It never')}</dt><dd>{t('رفع أو دمج أو نشر أو حذف أو صرف، ولا يبعت لبوت مشترك.','Pushes, merges, deploys, deletes, spends, or sends to a shared bot.')}</dd></div>
    </dl>
    <div className="mandate-form">
      <label>{t('أقصى عدد طلبات','Request limit')}<select data-testid="mandate-limit" value={requests} onChange={e=>limit(Number(e.target.value))}>{amounts}</select></label>
      <label className="worker-choice"><input type="checkbox" data-testid="mandate-google" checked={antigravity} onChange={e=>google(e.target.checked)}/>{t('استخدم Antigravity مع Claude لو متوصل، عشان المراجع يبقى من شركة تانية.','Use Antigravity with Claude when connected, so the reviewer comes from another provider.')}</label>
      <label className="worker-choice"><input type="checkbox" data-testid="mandate-opus" checked={opus} onChange={e=>strong(e.target.checked)}/>{t('استخدم Opus للقرارات المعمارية والأمنية. بيستهلك أكتر من اشتراكك.','Use Opus for architecture and security. It uses more of your plan.')}</label>
    </div>
    <button className="primary" data-testid="mandate-start" disabled={busy||occupied} onClick={()=>send({action:'start',requests,antigravity,opus,scope:value.offer.scope,consent:true})}>
      {t('موافق، ابدأ','Approve and start')}</button>
    <small>{t('الموافقة لمدة ','Valid for ')}{value.offer.days}{t(' أيام، للمشروع ده بمهامه الحالية بس. تقدر توقفه في أي وقت.',' days, for this project and its current tasks only. Stop it at any time.')}</small>
  </section>

  const phase=state==='finished'?t('المشروع خلص','The project is finished'):state==='paused'?t('المنسق متوقف','The orchestrator is paused'):
    value.phase==='owner'?t('مستني قرارك','Waiting for your decision'):value.phase==='building'?t('مستني نتيجة البناء','Waiting for the build'):t('المنسق شغال','The orchestrator is working')
  return <section className="mandate" data-testid="mandate" data-state={state} data-phase={value.phase}>
    <div className="mandate-head">
      <h3 role="status">{phase}</h3>
      {state==='active'&&<button disabled={busy} data-testid="mandate-stop" onClick={()=>send({action:'stop'})}>{t('وقّف المنسق','Stop the orchestrator')}</button>}
    </div>
    <label className="mandate-meter">{t('الطلبات','Requests')} <bdi>{used} / {cap}</bdi><progress max={cap||1} value={used}/></label>
    {state==='paused'&&<div className="mandate-pause"><p>{paused[value.reason??'']??value.reason}</p>
      {used>=cap?<div className="mandate-row"><select aria-label={t('طلبات إضافية','More requests')} value={requests} onChange={e=>limit(Number(e.target.value))}>{amounts}</select>
        <button className="primary" disabled={busy} data-testid="mandate-extend" onClick={()=>send({action:'extend',requests})}>{t('زوّد الطلبات','Add requests')}</button></div>:
        <button className="primary" disabled={busy||occupied} data-testid="mandate-resume" onClick={()=>send({action:'resume',scope:value.offer.scope})}>{t('موافق، كمّل','Approve and continue')}</button>}
    </div>}
    {asks.length>0&&<div className="mandate-asks">
      <h4>{t('محتاج قرارك في','Your decision is needed on')} {asks.length}</h4>
      {asks.map(ask=>{
        const [head,reason]=why[ask.kind]??[ask.kind,'']
        const votes=items.find(e=>e.id===ask.task)?.votes??[]
        const settled=decisions.includes(ask.kind)
        const again=['uncertain','stuck'].includes(ask.kind)&&(!ask.folder||ask.detail==='repeat')
        return <article key={ask.task} data-testid={'ask-'+ask.task} data-kind={ask.kind}>
          <strong><bdi>{title(ask.task)}</bdi></strong>
          <p>{head}. {reason}{ask.kind==='stuck'&&ask.detail&&<> ({failed[ask.detail]??unreadable})</>}{ask.kind==='held'&&ask.detail&&<> <bdi>({ask.detail})</bdi></>}</p>
          {votes.map(v=><p key={v.role} className="mandate-vote" data-verdict={v.verdict}><b>{name(v.role)}{vendor(v.provider)&&<> · <bdi>{vendor(v.provider)}</bdi></>}: {v.verdict==='approve'?t('موافق','approves'):t('طلب تعديل','asked for changes')}</b> <span dir="auto">{v.finding}</span></p>)}
          {settled&&ask.kind!=='code'&&votes.length>0&&<p><b>{t('رأي المنسق:','Recommendation:')}</b> {t('اعتمدها لو الاختيار مناسب ليك. الفريق هيكمّل عليها.','accept it if the choice suits you. The team then builds on it.')}</p>}
          <div className="mandate-row">
            {settled&&<button className="primary" disabled={busy} data-testid={'ask-accept-'+ask.task} onClick={()=>send({action:'accept',task:ask.task,folder:ask.folder})}>{t('اعتمدها','Accept')}</button>}
            {again&&<button className="primary" disabled={busy} data-testid={'ask-retry-'+ask.task} onClick={()=>send({action:'retry',task:ask.task})}>{t('جرّب تاني','Try again')}</button>}
            {ask.folder&&!['held','sql'].includes(ask.kind)&&<button disabled={busy} aria-expanded={writing===ask.task} data-testid={'ask-revise-'+ask.task} onClick={()=>mark(ask.task)}>{t('اطلب تعديل','Ask for a change')}</button>}
            {ask.folder&&<button data-testid={'ask-files-'+ask.task} onClick={()=>open(ask.task)}>{t('شوف الملفات','See the files')}</button>}
          </div>
          {correction(ask.task,ask.folder)}
        </article>
      })}
    </div>}
    {!!value.answers?.length&&<p role="status">{t('ردك اتسجل، وهيتطبق بعد الطلب الجاري.','Your answer is saved. It applies after the current request.')}</p>}
    {accepted.length>0&&<details data-testid="mandate-accepted"><summary>{t('اعتمدها المنسق من غيرك','Accepted without you')} ({accepted.length})</summary>
      <div className="mandate-asks">{accepted.map(item=><article key={item.id} data-settled="true">
        <strong><bdi>{title(item.id)}</bdi></strong>
        <div className="mandate-row"><button data-testid={'done-files-'+item.id} onClick={()=>open(item.id)}>{t('شوف الملفات','See the files')}</button>
          <button disabled={busy} aria-expanded={writing===item.id} data-testid={'done-revise-'+item.id} onClick={()=>mark(item.id)}>{t('اطلب تعديل','Ask for a change')}</button></div>
        {writing===item.id&&<small>{t('المهام اللي اتبنت عليها هترجع تتراجع معاها، وده بيستهلك طلبات.','Tasks built on it are reviewed again too, which uses requests.')}</small>}
        {correction(item.id,item.folder)}
      </article>)}</div></details>}
    {latest.length>0&&<><ol className="mandate-log" data-testid="mandate-latest">{latest.slice(0,1).map(entry)}</ol>
      {latest.length>1&&<details><summary>{t('سجل قرارات المنسق','Decision log')} ({latest.length})</summary>
        <ol className="mandate-log" data-testid="mandate-log" tabIndex={0} aria-label={t('سجل قرارات المنسق','Decision log')}>{latest.slice(1).map(entry)}</ol></details>}</>}
  </section>
}
