import {Fragment,useState} from 'react'
import type {PlanPreview,PlanRequest,PlanTask} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import type {Provider} from '../Providers'

export type PlanModels={plan:string;review:string}
export type PlanQuestion={question:string;why:string;options:string[];recommended:number}
export type PlanSession={
  phase:'idle'|'understanding'|'questions'|'planning'|'repairing'|'checking'|'improving'|'ready'|'failed'
  limit:number; ticket:string; used:number; models:PlanModels; request:PlanRequest
  summary:string; questions:PlanQuestion[]; answers:{question:string;answer:string}[]
  failure:''|'provider'|'format'|'limit'; again:boolean; problem?:string; material?:number
  review?:'approved'|'improved'|'open'|'missing'|'short'; path?:{short:boolean;why:''|'owner'|'workshop'|'parts'|'guarded';possible:boolean}; verdict?:''|'approve'|'changes'; notes?:string[]; findings?:string[]; unsaid?:boolean; open?:string[]
  stack?:{choice:string;reason:string;alternative:string}; later?:string[]; extras?:string[]; look?:string[]; idea?:string; examples?:{id:string;name:string;note:string}[]; chosen?:string[]
  topics?:{words:string[];on:boolean}; requests?:number; owner?:{index:number;kind:string;word?:string;from?:'task'|'idea'}[]; plan?:PlanPreview
}
export type PlanSessionService={
  read():Promise<PlanSession>
  start(body:PlanRequest&{models:PlanModels;material?:string}):Promise<PlanSession>
  answer(ticket:string,answers:string[]):Promise<PlanSession>
  again(ticket:string):Promise<PlanSession>
  topics(ticket:string,on:boolean):Promise<PlanSession>
  path(ticket:string,full:boolean):Promise<PlanSession>
  drop(ticket:string):Promise<PlanSession>
}

const running=['understanding','planning','repairing','checking','improving']
// Text follows the language of the plan. A line that starts with an English name must not flip.
const dirOf=(s:PlanSession)=>s.request.lang==='ar'?'rtl':'ltr'
// A colour code keeps its # in front inside an Arabic sentence.
const colours=(text:string)=>text.split(/(#[0-9a-f]{3,8}\b)/i).map((part,i)=>i%2?<bdi key={i} dir="ltr">{part}</bdi>:part)
export const isRunning=(s?:PlanSession)=>!!s&&running.includes(s.phase)

export function modelName(id:string,t:Translate){
  const claude={opus:'Claude Opus',sonnet:'Claude Sonnet',haiku:'Claude Haiku'}[id]
  return claude??(id.startsWith('agy:')?'Antigravity':id.startsWith('local:')?t('موديل محلي','Local model')+' '+id.split(':').slice(2).join(':'):id)
}
// The shared Instinct bot never receives an idea.
export function planners(rows:Provider[]){
  const of=(id:string)=>rows.find(r=>r.id===id&&r.enabled)?.models??[]
  const claude=['opus','sonnet','haiku'].filter(m=>of('claude').includes(m))
  return [...claude,...of('antigravity'),...of('local')]
}
const family=(id:string)=>id.includes(':')?id.split(':')[0]:'claude'
// The reviewer comes from another provider when one is connected.
export function suggestModels(list:string[]):PlanModels{
  const plan=list[0]??''
  return {plan,review:list.find(m=>family(m)!==family(plan))??list.find(m=>m!==plan)??plan}
}

export function PlanModelsForm({t,list,value,change,limit}:{t:Translate;list:string[];value:PlanModels;change:(v:PlanModels)=>void;limit:number}){
  const pick=(key:keyof PlanModels,label:string)=><label>{label}
    <select data-testid={'planner-model-'+key} value={value[key]} onChange={e=>change({...value,[key]:e.target.value})}>
      {list.map(m=><option key={m} value={m}>{modelName(m,t)}</option>)}
    </select></label>
  return <>
    <div className="plan-pair">
      {pick('plan',t('مين يخطط','Who plans'))}
      {pick('review',t('مين يراجع الخطة','Who checks the plan'))}
    </div>
    {family(value.plan)===family(value.review)&&<small>{t('الاتنين من نفس المزوّد. المراجعة أقوى لو من مزوّد تاني.','Both are from one provider. A check by another provider is stronger.')}</small>}
    <small>{t('الحد الأقصى '+limit+' طلبات للفكرة دي.','At most '+limit+' requests for this idea.')}</small>
  </>
}

export function PlanProgress({s,t,busy,again,stop,open}:{s:PlanSession;t:Translate;busy:boolean;again:()=>void;stop:()=>void;open:()=>void}){
  const rows=[
    {on:['understanding'],text:t('بيفهم الفكرة','Understands the idea'),by:s.models.plan},
    {on:['planning','repairing'],text:t('بيختار التقنية ويقسّم المهام','Chooses the technology and splits the work'),by:s.models.plan},
    // A small plan goes straight to the owner.
    ...(s.review==='short'?[]:[{on:['checking'],text:t('مراجع مستقل بيراجع الخطة','An independent reviewer checks the plan'),by:s.models.review},
      {on:['improving'],text:t('بيعدّل الخطة لو فيه ملاحظات','Improves the plan if the reviewer found something'),by:s.models.plan}])
  ]
  const failed=s.phase==='failed'
  const ready=s.phase==='ready'
  const at=ready?rows.length:failed?(s.summary?1:0):rows.findIndex(r=>r.on.includes(s.phase))
  const reasons={
    provider:t('الـAI ما ردش. ممكن يكون مش مسجل دخول أو الحصة خلصت.','The AI did not answer. It may be signed out or out of quota.'),
    format:t('الرد وصل بس ما ينفعش يتحول لخطة.','A reply arrived but could not be used as a plan.'),
    limit:t('الطلبات اللي وافقت عليها خلصت. ابدأ من جديد لو عايز تكمل.','The requests you approved are used up. Start again to continue.'),'':''
  }
  return <article className="plan-form" data-testid="planner-progress" data-phase={s.phase}>
    {s.summary&&<p dir={dirOf(s)}>{s.summary}</p>}
    <ol className="plan-steps">{rows.map((r,i)=><li key={i} data-state={i<at?'done':i===at?failed?'failed':'now':'next'} aria-current={i===at?'step':undefined}>
      <span><b>{r.text}</b><small>{modelName(r.by,t)}</small></span></li>)}</ol>
    <p role="status">{ready?t('الخطة وصلت وبتتفتح.','The plan arrived and is opening.'):failed?reasons[s.failure]:t('ممكن ياخد كام دقيقة. تقدر تسيب الشاشة وترجع.','This can take a few minutes. You can leave this screen and come back.')}</p>
    {failed&&s.problem&&<p data-testid="planner-problem">{t('السبب:','Reason:')} <bdi dir="ltr">{s.problem}</bdi></p>}
    <div className="plan-actions">
      <small>{t('الطلبات','Requests')} <bdi>{s.used} / {s.limit}</bdi></small>
      {failed&&s.again&&<button type="button" className="primary" disabled={busy} data-testid="planner-again" onClick={again}>{t('جرّب الخطوة دي تاني','Try this step again')}</button>}
      {ready&&<button type="button" className="primary" disabled={busy} data-testid="planner-open" onClick={open}>{t('افتح الخطة','Open the plan')}</button>}
      <button type="button" disabled={busy} data-testid="planner-stop" onClick={stop}>{failed?t('ارجع للوصف','Back to the brief'):t('وقّف التخطيط','Stop planning')}</button>
    </div>
  </article>
}

export function PlanQuestions({s,t,busy,send,stop}:{s:PlanSession;t:Translate;busy:boolean;send:(answers:string[])=>void;stop:()=>void}){
  const [picked,pick]=useState<number[]>(()=>s.questions.map(q=>q.recommended))
  const [own,write]=useState<string[]>(()=>s.questions.map(()=>''))
  const answers=s.questions.map((q,i)=>picked[i]===q.options.length?own[i].trim():q.options[picked[i]]??'')
  return <div className="plan-stack" data-testid="planner-questions">
    <div className="plan-note"><h3>{t('المنسق فهم الفكرة كده','How the orchestrator understood it')}</h3><p dir={dirOf(s)}>{s.summary}</p></div>
    {s.questions.map((q,i)=><article className="plan-form" key={i}><fieldset className="plan-choice">
      <legend dir={dirOf(s)}>{q.question}</legend>
      {q.why&&<p dir={dirOf(s)}>{q.why}</p>}
      {q.options.map((o,k)=><label className="plan-check" key={k}>
        <input type="radio" name={'question-'+i} data-testid={'planner-answer-'+i+'-'+k} checked={picked[i]===k} onChange={()=>pick(picked.map((v,n)=>n===i?k:v))}/>
        <span><bdi>{o}</bdi>{k===q.recommended&&<em>{t('المقترح','Suggested')}</em>}</span></label>)}
      <label className="plan-check"><input type="radio" name={'question-'+i} data-testid={'planner-answer-'+i+'-own'} checked={picked[i]===q.options.length} onChange={()=>pick(picked.map((v,n)=>n===i?q.options.length:v))}/>
        <span>{t('إجابة تانية','Another answer')}</span></label>
      {picked[i]===q.options.length&&<input dir="auto" maxLength={160} aria-label={t('إجابتك','Your answer')} data-testid={'planner-own-'+i} value={own[i]}
        onChange={e=>write(own.map((v,n)=>n===i?e.target.value:v))}/>}
    </fieldset></article>)}
    <div className="plan-actions">
      <small>{t('الطلبات','Requests')} <bdi>{s.used} / {s.limit}</bdi></small>
      <button type="button" disabled={busy} data-testid="planner-stop" onClick={stop}>{t('وقّف التخطيط','Stop planning')}</button>
      <button type="button" className="primary" data-testid="planner-answers" disabled={busy||answers.some(a=>!a)} onClick={()=>send(answers)}>{t('كمّل بالإجابات دي','Continue with these answers')}</button>
    </div>
  </div>
}

// Cost and owner decisions describe the plan as it arrived, so they are hidden once a task changes.
export function PlanSummary({s,t,tasks,busy,edited,again,liked,like,decide}:{decide:(call:'topics'|'path',on:boolean)=>void;liked:string[];like:(ids:string[])=>void;s:PlanSession;t:Translate;tasks:PlanTask[];busy:boolean;edited:boolean;again:()=>void}){
  const same=tasks.length===s.plan?.tasks.length&&tasks.every((x,i)=>['title','owner','acceptance'].every(k=>x[k as 'title']===s.plan?.tasks[i][k as 'title']))
  const [sure,confirm]=useState(false)
  const states={
    approved:t('مراجع مستقل وافق على الخطة.','An independent reviewer approved the plan.'),
    improved:s.verdict==='changes'?t('المراجع لقى ملاحظات، والخطة اتعدلت بعدها. النسخة المعدلة ما اتراجعتش تاني.','The reviewer found problems and the plan was changed. The new version was not checked again.'):
      t('فحص المكتب لقى نقص، والخطة اتعدلت بعده. النسخة المعدلة ما اتراجعتش تاني.','The Office found a gap and the plan was changed. The new version was not checked again.'),
    open:t('فيه ملاحظات على الخطة والتعديل ما وصلش. راجعها قبل ما تحفظ.','The plan has open findings and the improved version did not arrive. Read them before you save.'),
    short:s.path?.short?t('خطة من مهمتين. المكتب فحصها بقواعده ومفيش مراجع قراها، والمختبر هيراجع النتيجة على فكرتك.','A plan of two tasks. The Office checked it by its rules and no reviewer read it. The tester compares the result with your idea.'):
      t('محدش راجع الخطة دي غيرك. اطلب مراجعة قبل ما تحفظ.','Nobody else has reviewed this plan. Ask for a check before you save.'),
    missing:t('مراجعة الخطة ما وصلتش. محدش راجعها غيرك.','The check of this plan did not arrive. Nobody else has reviewed it.')
  }
  const kinds:Record<string,string>={look:t('شكل الصفحة النهائي','how the finished page looks'),design:t('شكل التصميم','the design direction'),access:t('أمان وصلاحيات','security or access'),database:t('قاعدة بيانات','database'),operations:t('تشغيل أو نشر','operations'),
    technology:t('اختيار تقنية','technology'),sensitive:t('أمان أو دفع أو بيانات خاصة','security, payments or private data')}
  // One row for each reason. A word in the idea holds every task back, so it is said once.
  const held=Object.values((s.owner??[]).reduce<Record<string,{kind:string;word?:string;from?:string;tasks:number[]}>>((all,o)=>{
    const key=[o.kind,o.word,o.from].join('|')
    ;(all[key]??={kind:o.kind,word:o.word,from:o.from,tasks:[]}).tasks.push(o.index+1)
    return all
  },{}))
  // Words about running systems may only name what the product shows. The owner knows that, the Office does not.
  const topics=s.topics?.words??[],topic=(word='')=>topics.find(x=>word.toLowerCase().match(/[a-z0-9/-]+/g)?.includes(x))
  const good=s.review==='approved'||s.review==='short'&&!!s.path?.short||s.review==='improved'&&!s.open?.length
  return <article className="plan-form plan-summary" data-testid="planner-summary">
    <p dir={dirOf(s)}>{s.summary}</p>
    <dl>
      <div><dt>{t('التقنية','Technology')}</dt><dd dir={dirOf(s)}><b>{s.stack?.choice}</b></dd><dd dir={dirOf(s)}>{s.stack?.reason}</dd>
        {s.stack?.alternative&&<dd dir={dirOf(s)}><small>{t('البديل:','Alternative:')} {s.stack.alternative}</small></dd>}</div>
      {!!s.look?.length&&<div data-testid="planner-look"><dt>{s.path?.short?t('اقتراح للشكل، والمبرمج يختار أحسن منه لو يخدم الاستخدام','Proposed look, the developer may choose a better one for the use'):t('اتجاه الشكل','Direction of the look')}</dt>{s.look.map((x,i)=><dd dir={dirOf(s)} key={i}>{colours(x)}</dd>)}
        {s.idea&&<dd dir={dirOf(s)}><small>{t('فكرة تانية من المراجع، والمنفذ ياخد منها لو أقوى:','A second idea from the reviewer, used only where it is stronger:')} {colours(s.idea)}</small></dd>}</div>}
      {s.answers.length>0&&<div><dt>{t('إجاباتك','Your answers')}</dt>{s.answers.map((a,i)=><dd dir={dirOf(s)} key={i}>{a.question} <b>{a.answer}</b></dd>)}</div>}
      {!!s.extras?.length&&<div data-testid="planner-extras"><dt>{t('مش مطلوب، والمبرمج يضيف الصغير المفيد منه','Not required, the developer adds the small useful ones')}</dt><dd><ul>{s.extras.map((x,i)=><li dir={dirOf(s)} key={i}>{x}</li>)}</ul></dd></div>}
      {!!s.later?.length&&<div data-testid="planner-later"><dt>{t('مؤجل لنسخة تانية','Left for a later version')}</dt><dd><ul>{s.later.map((x,i)=><li dir={dirOf(s)} key={i}>{x}</li>)}</ul></dd></div>}
      {!!s.examples?.length&&<div data-testid="planner-examples"><dt>{t('مستوى الشغل المطلوب','The level to reach')}</dt>
        <dd>{t('الفريق هيشوف صور الشغل ده ويعمل حاجة مختلفة في نفس القوة. لحد 2.','The team sees pictures of this work and makes something different that is just as strong. Up to 2.')}</dd>
        {s.examples.map(e=><dd key={e.id}><label className="plan-check"><input type="checkbox" data-testid={'planner-example-'+e.id} checked={liked.includes(e.id)} disabled={busy||!liked.includes(e.id)&&liked.length>=2}
          onChange={()=>like(liked.includes(e.id)?liked.filter(x=>x!==e.id):[...liked,e.id])}/><span><bdi>{e.name}</bdi>{s.chosen?.includes(e.id)&&<em>&nbsp;{t('اختاره المنسق','Picked by the orchestrator')}</em>}</span></label></dd>)}</div>}
      {same&&s.path&&<div data-testid="planner-path" data-short={s.path.short}><dt>{t('طريق الشغل','How the work goes')}</dt>
        <dd><b>{s.path.short?t('قصير. ','Short. '):t('كامل. ','Full. ')}</b>{s.path.short?t('مبرمج واحد يعمل الصفحة كلها ومعاها README، والمكتب يجربها بنفسه من غير طلبات، ومختبر مستقل واحد يراجعها. تصليحة واحدة، ولو لسه فيها عيب بترجعلك.','One developer makes the whole page with its README, the Office tries it without requests, and one independent tester reviews it. One correction, and then a remaining defect comes to you.'):
          t('كل مهمة ليها مراجعينها. ','Every task has its reviewers. ')+{'':'',owner:t('إنت اخترت كده.','You chose this.'),workshop:t('الطريق القصير محتاج الورشة، وهي مش متاحة على الجهاز ده.','The short path needs the workshop, which is not available on this computer.'),
            parts:t('الشغل أكبر من صفحة ومختبر.','The work is more than one page and a tester.'),guarded:s.path.possible?t('لو علّمت على الكلام اللي تحت، الطريق يبقى قصير.','Tick the words below and the path becomes short.'):t('فيه كلام محمي لازم يرجعلك.','Guarded words have to come back to you.')}[s.path.why]}</dd>
        {(s.path.short||s.path.why==='owner')&&<dd className="plan-choice"><label className="plan-check"><input type="checkbox" data-testid="planner-full" checked={s.path.why==='owner'} disabled={busy} onChange={e=>decide('path',e.target.checked)}/>
          <span><b>{t('عايز كل المراجعات','I want every review')}</b><small>{t('مراجع كود ومراجع شكل يقروا كل نسخة، وتقرير الاختبار بيتراجع هو كمان. الطلبات بتبقى الضعف أو أكتر.','A code reviewer and a design reviewer read every version, and the test report is reviewed too. It takes twice the requests or more.')}</small></span></label></dd>}</div>}
      {same&&<div><dt>{t('تكلفة التنفيذ','Cost to build')}</dt><dd>{s.path?.short?t('حوالي '+s.requests+' طلبات، و2 كمان لو احتاجت تصليح.','About '+s.requests+' requests, and 2 more if it needs a correction.'):
        t('حوالي '+s.requests+' '+((s.requests??0)<11?'طلبات':'طلب')+' من غير تصليحات، والتصليح ممكن يزودهم للضعف أو أكتر. التفويض الواحد حده 30.','About '+s.requests+' requests without corrections, which can double that or more. One mandate allows 30.')}</dd></div>}
      {same&&<div><dt>{t('هيرجع لقرارك','Comes back to you')}</dt>{held.length?<>{held.map((o,i)=><dd key={i}>{t('مهمة','Task')} {o.tasks.join(t('، ',', '))}: {topic(o.word)?topic(o.word)?.includes('-')?t('اسم خدمة','the name of a service'):kinds.operations:kinds[o.kind]??kinds.sensitive}{o.word&&<>{o.from==='idea'?t('، بسبب كلمة في وصف الفكرة: ',', because of a word in the idea: '):t('، بسبب كلمة في المهمة: ',', because of a word in the task: ')}<bdi><b>{o.word}</b></bdi></>}</dd>)}
        {held.some(o=>o.from==='idea'&&!topic(o.word))&&<dd><small>{t('لو الكلمة دي مجرد مثال أو اسم، غيّرها في الفكرة وخطط تاني عشان المهام ما ترجعلكش من غير داعي.','If that word is only an example or a name, change it in the idea and plan again, so the tasks do not come back to you without need.')}</small></dd>}</>:
        <dd>{s.unsaid&&<b>{t('إجاباتك فيها أمان أو دفع أو بيانات خاصة، ومفيش مهمة بتقول كده. ','Your answers mention security, payments or private data, and no task does. ')}</b>}{t('مفيش مهمة مكتوب فيها أمان أو صلاحيات أو بيانات خاصة. لو مهمة فيها حاجة منهم، اكتبها في معيار القبول.','No task mentions security, access or private data. If one involves them, say so in its acceptance criteria.')}</dd>}</div>}
      {!!topics.length&&<div><dt>{t('كلام عن التشغيل وأسماء خدمات','Words about running systems, and service names')}</dt><dd className="plan-choice"><label className="plan-check"><input type="checkbox" data-testid="planner-topics" checked={!!s.topics?.on} disabled={busy} onChange={e=>decide('topics',e.target.checked)}/>
          <span><b>{t('المشروع بيعرض الكلام ده بس، ومحدش هنا بينفّذه أو بيبني الخدمات دي: ','This product only shows these words. Nobody here carries them out or builds these services: ')}{topics.map((x,i)=><Fragment key={x}>{i>0&&t('، ',', ')}<bdi>{x}</bdi></Fragment>)}</b>
            <small>{t('علّم هنا لو ده صح. المهام مش هترجعلك بسبب الكلام ده، وAntigravity يقدر يشتغل فيها لو سمحتله. قواعد أي كلام تاني عن الدخول والصلاحيات والبيانات الشخصية والفلوس زي ما هي.',
              'Tick this if it is true. Tasks do not come back to you because of these words, and Antigravity may work on them if you allow it. The rules for other words about sign-in, permissions, personal data and money stay as they are.')}</small></span></label></dd></div>}
    </dl>
    <div className="plan-verdict" data-good={good} data-testid="planner-review" data-review={s.review}>
      <strong>{states[s.review??'missing']}</strong>
      <small>{t('خطط:','Planned by')} {modelName(s.models.plan,t)}{!['missing','short'].includes(s.review??'')&&<>{t('، راجع:',', checked by')} {modelName(s.models.review,t)}</>}</small>
      {!!s.open?.length&&<ul>{s.open.map((x,i)=><li dir={dirOf(s)} key={i}>{x}</li>)}</ul>}
      {!(s.review==='open'&&s.verdict==='changes')&&!!s.findings?.length&&<details><summary>{t('ملاحظات المراجع','What the reviewer said')} ({s.findings.length})</summary><ul>{s.findings.map((x,i)=><li dir={dirOf(s)} key={i}>{x}</li>)}</ul></details>}
      {s.review!=='open'&&!!s.notes?.length&&<details><summary>{t('ملاحظات فحص المكتب','What the Office found')} ({s.notes.length})</summary><ul>{s.notes.map((x,i)=><li dir={dirOf(s)} key={i}>{x}</li>)}</ul></details>}
      {sure&&<p role="alert">{t('ده هيمسح التعديلات اللي عملتها في المهام. دوس تاني لو موافق.','This discards the changes you made to the tasks. Press again to continue.')}</p>}
      {s.again&&<button type="button" disabled={busy} data-testid="planner-again" onClick={()=>edited&&!sure?confirm(true):again()}>{s.review==='short'?t('اطلب مراجعة الخطة','Ask for a check of the plan'):s.review==='missing'?t('اطلب المراجعة تاني','Request the check again'):t('اطلب التعديل تاني','Request the change again')}</button>}
    </div>
  </article>
}
