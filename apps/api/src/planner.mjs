import { credentials } from './credentials.mjs'
import { classify } from './routing.mjs'
import { createHmac, randomBytes } from 'node:crypto'
import { criteriaLimit, json } from '../../../scripts/common.mjs'
import { team, profile } from '../../../scripts/team.mjs'
import { board, commitPlan, validate } from '../../../scripts/workflow.mjs'
import { claudeModel } from './claude.mjs'
import { agyProvider } from './antigravity.mjs'
import { localProviders } from './local-models.mjs'
import { gatewayFor } from './chat.mjs'
import { findBrowser } from './camera.mjs'
import { materialLimit,saveMaterial } from './material.mjs'
import { chooseExamples,examples as shelf,limits as shelfLimits } from './examples.mjs'
import { createPlanning, planLimit } from './plan-session.mjs'
import { closed, makerOf, planned, records, routeOf } from './staffing.mjs'
import { flat, laterOf, unmarked, ownerTasks, planTasks, planTopics, requests, unsaid, wayOf } from './plan-rules.mjs'
import { clean as usable,clean as acceptable } from './artifacts.mjs'

const inputs = ['id','brief','lang','strategy','mode','ai','consent']
const columns = ['title','owner','acceptance','reason','after']
const roles = ['business-analyst','frontend-developer','backend-developer','mobile-developer',
  'devops-engineer','qa-engineer','code-reviewer','software-architect','security-engineer',
  'technical-writer','database-engineer','ui-ux-designer','project-manager']

import { addPipelineWork, finishPipelinePlan } from './pipeline-plan.mjs'

export function offline({ brief, lang }) {
  const say = (en,ar) => lang === 'ar' ? ar : en
  // Titles end on a whole word.
  const letters = Array.from(brief)
  const start = letters.slice(0,55).join('')
  const subject = letters.length <= 55 ? start : (/^(.{20,})\s\S*$/su.exec(start)?.[1] ?? start) + '…'
  const tasks = []
  function add(owner,title,acceptance,reason,after = [0]) {
    tasks.push({ owner, title:title + ' · ' + subject, acceptance, reason, after })
  }
  add('business-analyst',say('Define the first user journey','حدد أول رحلة للمستخدم'),
    say('State the actor, inputs, expected result and one exclusion','وضح المستخدم والمدخلات والنتيجة وحاجة خارج النطاق'),
    say('Agree on scope before building','لتحديد النطاق قبل التنفيذ'),[])
  const mobile = /mobile|android|ios\b|موبايل|موبيل|جوال|هاتف|تطبيق حجز/i.test(brief)
  const web = /web|site|interface|dashboard|صفحة|موقع|واجهة|لوحة|ويب/i.test(brief)
  const ops = /devops|pipeline|\bbuild (?:agent|pipeline|job|server)|deploy|ci\/cd|\biis\b|docker|نشر|بنية تحتية/i.test(brief)
  const serviceBrief = brief.replace(/\bazure\s*devops\s+server\b/ig, 'Azure DevOps')
  // Bookings, stock and the like have to be kept somewhere, so they need more than a screen.
  const records = /\b(?:booking|reservation|inventory|appointment)s?\b|حجز|مواعيد|مخزون|عيادة/i.test(brief)
  const api = records || /api|backend|database|server|خادم|بيانات|باك اند|full.?stack/i.test(serviceBrief)
  const tool = !api && !ops && !mobile && !web && /\b(?:cli|command[- ]line|script|bot|python)\b|سطر أوامر|سكريبت|سكربت|(?<!\p{L})(?:أداة|اداة|بوت)(?!\p{L})/iu.test(brief)
  if (api) add('backend-developer',say('Build the service contract','جهز عقد الخدمة'),
    say('Test valid and invalid requests with synthetic data','اختبر طلب صحيح وطلب غلط ببيانات تجريبية'),
    say('Isolate validation and data handling','لعزل التحقق ومعالجة البيانات'))
  if (tool) add('backend-developer',say('Build the tool','نفذ الأداة'),
    say('Show one correct run and one clear error with sample input','اعرض تشغيل صحيح ورسالة خطأ واضحة بمدخلات تجريبية'),
    say('Write the code that does the work','لكتابة الكود اللي بيعمل الشغل'))
  if (web || records && !mobile || /full.?stack/i.test(brief)) add('frontend-developer',say('Build a responsive screen','نفذ شاشة متجاوبة'),
    say('Show success, empty and error states at two widths','اعرض النجاح والفراغ والخطأ على مقاسين'),
    say('Cover the user interface','لتغطية واجهة المستخدم'),api ? [1] : [0])
  if (mobile) add('mobile-developer',say('Implement the phone flow','نفذ رحلة الموبايل'),
    say('Resume after interruption without duplicate submission','كمل بعد الانقطاع من غير تكرار الإرسال'),
    say('Handle device interruptions','لمعالجة انقطاع الاتصال'),api ? [1] : [0])
  if (/sql|database|postgres|oracle|قواعد بيانات|قاعدة بيانات/i.test(brief)) add('database-engineer',
    say('Design the data model','صمم نموذج البيانات'),say('Check constraints and reversible changes on sample data','راجع القيود وإمكانية الرجوع ببيانات تجريبية'),
    say('Review storage assumptions','لمراجعة افتراضات التخزين'))
  if (/security|auth|permissions|صلاحيات|دخول|حماية/i.test(brief)) add('security-engineer',
    say('Review access requirements','راجع صلاحيات الوصول'),say('Document allowed and denied actions by role','وثق الإجراءات المسموحة والمرفوضة لكل دور'),
    say('Check the access model','لمراجعة نموذج الصلاحيات'))
  const pipelinePlan = addPipelineWork({brief, ops, tasks, say, add, subject})
  if (ops && !pipelinePlan.delivery) add('devops-engineer',say('Prepare a local pipeline rehearsal','جهز تجربة محلية للبناء'),
    say('Document repeatable build and rollback without deploying','وثق البناء والرجوع من غير نشر'),
    say('Check reproducibility','للتأكد إن النتيجة قابلة للتكرار'))
  if (tasks.length === 1) add('software-architect',say('Prototype the smallest useful outcome','جهز نموذج مبسط للنتيجة'),
    say('Demonstrate the main scenario and record open assumptions','اعرض السيناريو الأساسي وسجل الافتراضات'),
    say('Clarify feasibility before implementation','لتوضيح الجدوى قبل التنفيذ'))
  const work = tasks.slice(1).map((_,i) => i+1)
  add('qa-engineer',say('Verify the agreed outcome','اختبر النتيجة المتفق عليها'),
    say('Record expected and actual results for success and failure','سجل المتوقع والفعلي للنجاح والفشل'),
    say('Check acceptance independently','لتحقق مستقل من القبول'),work)
  add('code-reviewer',say('Review evidence before handoff','راجع الأدلة قبل التسليم'),
    say('List defects and remaining risks for owner review','سجل العيوب والمخاطر المتبقية لمراجعة المالك'),
    say('Separate approval from delivery','لفصل الموافقة عن التسليم'),[tasks.length-1])
  if (pipelinePlan.delivery) return finishPipelinePlan(pipelinePlan,tasks,work,say)
  return { tasks, questions:[
    say('Which user and outcome define the first release?','مين أول مستخدم وإيه النتيجة المطلوبة لأول إصدار؟'),
    mobile ? say('Which devices and offline cases matter?','إيه الأجهزة وحالات انقطاع الاتصال المطلوبة؟')
      : api ? say('Which fields and access rules are required?','إيه الحقول وصلاحيات الوصول المطلوبة؟')
      : say('What can wait until a later release?','إيه اللي ممكن يتأجل لإصدار تاني؟')
  ] }
}

function assign({ maker, ...row }, input, staff, routes, material, topics) {
  const person = staff.get(row.owner), task = topics.length ? { ...row,topics } : row
  const complex=/\b(?:rbac|oauth|authentication|migration[s]?|rollback|recovery|permissions?|authorization|idempotent)\b|صلاحيات|استرجاع|مصادقة/i.test(row.title+' '+row.acceptance)
  const route = input.strategy === 'custom' ? (topics.length && person.route === 'instinct' ? 'claude-standard' : person.route) :
    input.strategy === 'economy' ? (!topics.length && ['routine','implementation'].includes(classify(row)) ? 'instinct' : 'claude-standard') :
    input.strategy === 'quality' ? 'claude-opus' :
    // A smart plan names the maker of each task. The company's own limits come first.
    input.ai ? routeOf(planned(maker,task,closed({ task,brief:input.brief,material }))) :
    ['software-architect','security-engineer'].includes(row.owner) ? 'claude-opus' :
    complex ? 'claude-standard' :
    ['qa-engineer','technical-writer'].includes(row.owner) ? 'google-fast' :
    ['frontend-developer','backend-developer','mobile-developer'].includes(row.owner) ? 'instinct' :
    'claude-standard'
  const preferred = input.strategy === 'custom' && route === person.route && person.modelId
  return { ...row, owner:input.mode === 'manual' ? '' : row.owner,
    route, modelId:preferred || routes[route].model || 'instinct' }
}

// AI that may plan. The shared Instinct bot is left out: an idea can be private.
function connected() {
  const google = agyProvider()
  return [...['opus','sonnet','haiku'].filter(modelId => claudeModel({ active:true, route:'claude-standard', modelId })),
    ...(google ? [google] : []), ...localProviders()]
}

export function registerPlanner(app, { check, text, sensitive, transport, key:wrapperKey, executeClaude, ask, models = connected, workshop = () => !!findBrowser() }) {
  const key = randomBytes(32)
  const gateway = gatewayFor(app)
  ask ??= options => gateway.request({ ...options, consent:true, artifactContext:true, planning:true, transport, key:wrapperKey, executeClaude })
  const available = () => { const staff = team(); return roles.filter(id => staff.get(id)?.active) }
  const planning = createPlanning({ ask, staff:available, safe:value => usable(value,sensitive) })
  function exact(obj, keys) {
    check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k)))
  }
  function clean(value,limit = 220) {
    const s = text(value,limit)
    // The same rule as the work itself. Otherwise a saved plan could never run.
    check(usable(s,sensitive))
    return s
  }
  function request(body,commit = false) {
    exact(body,commit ? [...inputs,'approved','revision','tasks'] : inputs)
    const { id,lang,strategy,mode,ai,consent } = body
    check(typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id))
    clean(id,48)
    check(['en','ar'].includes(lang) && ['economy','quality','balanced','custom'].includes(strategy))
    check(['auto','hybrid','manual'].includes(mode) && typeof ai === 'boolean')
    check(consent === ai,403)
    return { id, brief:clean(unmarked(body.brief),600), lang,strategy,mode,ai,consent }
  }
  function snapshot(data,input) {
    const staff = team()
    const routes = json('office/routing.json')
    const profiles = [...staff.values()].map(profile)
    function revision(tasks) {
      const locked = input.mode === 'auto' ? tasks.map(t => [t.owner,t.route,t.modelId]) : []
      return createHmac('sha256',key).update(JSON.stringify([data,profiles,routes,input,locked])).digest('hex')
    }
    return { staff,routes,revision }
  }
  function rows(tasks,state,generated) {
    check(Array.isArray(tasks) && tasks.length > 0 && tasks.length <= 16)
    return tasks.map((t,i) => {
      const { maker,...given } = t
      exact(generated ? given : t,generated ? columns : [...columns,'route','modelId'])
      const { owner,after,route,modelId } = t
      check(state.staff.get(owner)?.active)
      check(Array.isArray(after) && new Set(after).size === after.length &&
        after.every(n => Number.isInteger(n) && n >= 0 && n < i))
      const row = { owner,after,title:clean(t.title),acceptance:clean(t.acceptance,criteriaLimit),reason:clean(t.reason) }
      if (generated) {
        check(roles.includes(owner))
        return { ...row,maker }
      }
      check(typeof route === 'string' && Object.hasOwn(state.routes,route))
      check(typeof modelId === 'string' && (!modelId || (clean(modelId,100) === modelId &&
        /^[A-Za-z0-9][A-Za-z0-9._:/-]*(?: [A-Za-z0-9._:/-]+)*$/.test(modelId) &&
        !/(\.\.|\/\/|^[a-f0-9]{32,}$|(?:^|\/)(?:sk-|ghp_|github_pat_|xox[baprs]-|AIza|AKIA))/i.test(modelId))))
      return { ...row,route,modelId:modelId||state.routes[route].model||'instinct' }
    })
  }

  function preview(plan,input,state,material = false,topics = []) {
    exact(plan,['questions','tasks'])
    check(Array.isArray(plan.questions) && plan.questions.length <= 6)
    const questions = plan.questions.map(q => clean(q))
    const tasks = rows(plan.tasks,state,true).map(t => assign(t,input,state.staff,state.routes,material,topics))
    for (const t of tasks) if (t.modelId) clean(t.modelId,100)
    return { questions,tasks,revision:state.revision(tasks) }
  }
  function substitute(tasks,lang) {
    const staff = available()
    return tasks.map(row => staff.includes(row.owner) ? row : { ...row,
      owner:staff.includes('project-manager') ? 'project-manager' : staff[0],
      reason:lang === 'ar' ? 'المختص مش متاح، راجع التكليف البديل' : 'Specialist unavailable. Review this substitute.' })
  }
  function open(body) {
    const input = request(body)
    const data = validate(board())
    check(!data.projects.some(p => p.id === input.id),409)
    check(available().length > 0,409)
    return { input,data }
  }

  // Splits by words in the brief. Works without any AI and is only a starting point.
  app.post('/v1/planner/preview',req => {
    check(req.body?.ai === false)
    const { input,data } = open(req.body)
    const plan = offline(input)
    return preview({ ...plan,tasks:substitute(plan.tasks,input.lang) },input,snapshot(data,input))
  })

  const place = '/v1/planner/session'
  // Examples reach only the workshop, because their pictures are opened there.
  const seen = on => ({ workshop:on,examples:on ? shelf().map(({ id,name,note }) => ({ id,name,note })) : [] })
  function view(s) {
    if (!s) return { phase:'idle',limit:planLimit }
    const { ticket,id,brief,lang,strategy,mode,phase,used,models:chosen,summary,questions,answers,failure,resume } = s
    const base = { ticket,phase,used,limit:planLimit,models:chosen,request:{ id,brief,lang,strategy,mode,ai:true,consent:true },
      summary,questions,answers,failure,problem:failure === 'format' ? s.problem : '',again:Boolean(resume) && used < planLimit,material:s.material.length }
    if (phase !== 'ready') return base
    return { ...base,review:s.review,verdict:s.verdict,notes:s.notes,findings:s.findings,open:s.open,unsaid:unsaid(s),stack:s.plan.stack,look:s.plan.look,idea:s.kept ? s.idea : '',later:laterOf(s).out,extras:laterOf(s).add,
      ...(s.workshop ? { examples:s.examples.filter(e => shelf().some(x => x.id === e.id)),chosen:(s.chosen ?? []).filter(id => shelf().some(e => e.id === id)) } : {}),
      topics:{ words:planTopics(s),on:s.topics.length > 0 },path:{ ...wayOf(s),possible:wayOf({ ...s,full:false },planTopics(s)).short },requests:requests(planTasks(s),brief,s.workshop,wayOf(s).short),owner:ownerTasks(planTasks(s),brief,s.workshop),
      plan:preview({ questions:[],tasks:substitute(s.plan.tasks,lang) },base.request,snapshot(validate(board()),base.request),!!s.material,s.topics) }
  }
  function held(body,...keys) {
    exact(body,['ticket',...keys])
    const s = planning.current()
    check(s && s.ticket === body.ticket,409)
    return s
  }
  app.get(place,() => view(planning.current()))
  // Room for the source material in Arabic. The other routes keep their small limit.
  app.post(place,{ bodyLimit:131072 },(req,reply) => {
    const { models:chosen,material:given = '',...body } = req.body ?? {}
    check(body.ai === true)
    const { input } = open(body)
    check(typeof given === 'string')
    const material = unmarked(given).replace(/^\uFEFF/u,'').replace(/\r\n?/g,'\n').trim()
    check(material.length <= materialLimit && (!material || acceptable(material,sensitive)))
    exact(chosen,['plan','review'])
    const usable = models()
    check(usable.includes(chosen.plan) && usable.includes(chosen.review),409)
    // Source material may hold private facts, so only Claude reads it.
    check(!material || [chosen.plan,chosen.review].every(id => !id.includes(':')),400)
    check(!planning.busy(),409)
    return reply.code(202).send(view(planning.begin({ ...input,material,records:records(),...seen(workshop() && models().some(id => id === 'opus' || id === 'sonnet')) },{ ...chosen })))
  })
  app.post(place + '/answer',(req,reply) => {
    const s = held(req.body,'answers')
    check(s.phase === 'questions',409)
    const { answers } = req.body
    check(Array.isArray(answers) && answers.length === s.questions.length)
    const replies = answers.map(a => clean(flat(a),160))
    // They are stored as one line, so the line has to pass as well.
    check(replies.every((a,i) => usable(s.questions[i].question + ' ' + a,sensitive)))
    planning.answer(s,replies)
    return reply.code(202).send(view(s))
  })
  app.post(place + '/again',(req,reply) => {
    const s = held(req.body)
    check(s.resume && s.used < planLimit,409)
    planning.again(s)
    return reply.code(202).send(view(s))
  })
  // The owner says whether these words only name what the product shows. The Office picks the words, never the window.
  app.post(place + '/topics',req => {
    const s = held(req.body,'on')
    check(typeof req.body.on === 'boolean')
    const words = s.phase === 'ready' ? planTopics(s) : []
    check(words.length,409)
    planning.decide(s,req.body.on ? words : [])
    return view(s)
  })
  // The owner may ask for every review of the full path. The Office alone decides whether the short one is possible.
  app.post(place + '/path',req => {
    const s = held(req.body,'full')
    check(typeof req.body.full === 'boolean')
    check(s.phase === 'ready' && wayOf({ ...s,full:false }).short,409)
    planning.choose(s,req.body.full)
    return view(s)
  })
  // Also stops a running request from having any effect. Its reply is ignored.
  app.post(place + '/drop',req => { held(req.body); planning.drop(); return view() })

  app.post('/v1/planner/commit',{ bodyLimit:49152 },(req,reply) => {
    const { session,examples:liked,...body } = req.body ?? {}
    const input = request(body,true)
    const { approved,revision,tasks } = body
    // A plan from an AI is saved together with the decisions that the owner saw next to it.
    const s = input.ai ? planning.current() : undefined
    if (input.ai) check(s?.phase === 'ready' && s.ticket === session &&
      ['id','brief','lang','strategy','mode'].every(k => s[k] === input[k]),412)
    else check(session === undefined)
    check(liked === undefined || s?.workshop && Array.isArray(liked) && liked.length <= shelfLimits.chosen && new Set(liked).size === liked.length && liked.every(id => typeof id === 'string' && s.examples.some(e => e.id === id)))
    check(approved === true,403)
    check(typeof revision === 'string' && /^[a-f0-9]{64}$/.test(revision))
    const result = commitPlan(input.id,input.brief,data => {
      const state = snapshot(data,input)
      check(Array.isArray(tasks) && tasks.length <= 16 && tasks.every(t => t && typeof t === 'object'))
      check(state.revision(tasks) === revision,412)
      const approvedRows = rows(tasks,state,false)
      check(!data.projects.some(p => p.id === input.id),409)
      // Saved first, so a project never starts without the text that its plan was made from.
      saveMaterial(input.id,s?.material ?? '')
      // One that was deleted since the plan was made is left out.
      chooseExamples(input.id,(liked ?? []).filter(id => shelf().some(e => e.id === id)))
      // The mandate follows the choice that the owner saw. A shared bot is never one of them.
      const topics = s?.topics.length ? { topics:s.topics } : {}
      return approvedRows.map(row => ({ ...row,...topics,...(s && input.strategy !== 'economy' ? { maker:makerOf(row) } : {}) }))
    },s ? planning.decisions(s) : [],s && wayOf(s).short ? 'short' : '')
    if (s) planning.drop()
    return reply.code(201).send(result)
  })
}
