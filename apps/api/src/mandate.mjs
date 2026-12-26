import {existsSync} from 'node:fs'
import {change,json,path,LockedError,acceptedAs} from '../../../scripts/common.mjs'
import {board,validate,reviseTasks} from '../../../scripts/workflow.mjs'
import {without} from './routing.mjs'
import {risky,reviewState,projectScope,ancestors,developer,tested} from './reviews.mjs'
import {agyProvider} from './antigravity.mjs'
import {localModels,localProviders} from './local-models.mjs'
import {wanted,retesting,recorded,openDefects,corrections,checksKey} from './acceptance.mjs'
import {githubSettings,modes} from './github.mjs'
import {randomUUID} from 'node:crypto'
import {heldBack,investigate,loose} from './build-trust.mjs'
import {grouped,mendCost,mark,returnable,separate} from './last-review.mjs'

// One owner approval lets the orchestrator work on one project within fixed limits.
// It never deploys, merges or adds a provider the owner did not pick. It uploads code only
// to the project's own private repository, and only when the owner chose that.
// `wish` is what the prompt of a correction can show of the owner's own words.
export const bounds={requests:30,days:7,polls:40,log:200,wish:2600}
const file=id=>'office/memory/private/mandate-'+id+'.json'
const hooks={before(){},after(){}}
const order=['return','accept','publish','revise','review','retry','draft','build']
const recoverable=['provider','files','format','unchecked','file-count','summary','readonly','content','duplicate','invalid-output']
// What the answer of a provider can be the reason for. A stop, a changed board or a full disk says nothing about it.
const spoils=[...recoverable,'unchanged','unsafe','path','limit']
const locked=error=>error instanceof LockedError||/^Another writer holds/.test(error?.message??'')
const coder=task=>['frontend-developer','backend-developer','mobile-developer'].includes(task.owner)
// A developer's delivery is code even when it arrives as Markdown.
const documents=(task,item)=>!coder(task)&&
  item.files.length>0&&item.files.every(name=>/\.md$/i.test(name)||name==='docs/openapi.yaml')
// Writing down an agreed interface is ordinary work. Choosing a technology is not.
const agreed=title=>/\b(contract|openapi)\b|(?:^|\s)عقد(?=\s|$)/i.test(title)&&
  !/\b(choose|choice|select\w*|pick|compare|comparison|evaluate|stack|framework|technology|vendor)\b|اختيار|اختار|اختر|مقارنة|تقني|إطار/i.test(title)

// What somebody proves who they are with. The number of a table or an order is none of it.
const proof=String.raw`(?:حساب|كود|رقم(?! (?:ال)?(?:طاول|ترابيز|طلب|صفح|[أا]وض|غرف))|رمز|[إا]يميل|موبايل|بصم[ةه]|باس)\p{L}*`
// Work that signs people in, limits what they may do, or holds personal or money records.
// The list never looks at the words around one, because the plan screen tests short phrases with it.
// In Arabic every "entry" counts, because people ask for a login in too many ways to list. The entry of goods is taken out below.
// A PIN counts where somebody enters it or opens something with it, because a map has pins too.
export const guarded=new RegExp(/\b(auth\w*|log[- ]?ins?|log(?:s|ged|ging)[- ]in|sign[- ]?(?:in|up|on)s?|sign(?:s|ed|ing)[- ](?:in|up)|(?:log(?:s|ged|ging)?|sign(?:s|ed|ing)?)(?:[- ]into| (?:(?:the|an?|each|every|new) )?(?:users?|members?|customers?|visitors?|guests?|staff|students?|employees?|patients?|them|him|her|you|people) (?:in|up)| back in)|log[- ]?outs?|sign[- ]?outs?|two[- ](?:step|factor) (?:verification|authentication|log[- ]?in|sign[- ]?in|codes?|checks?)|2fa|mfa|otps?|one[- ]time (?:code|password|pin)s?|passkeys?|pin (?:codes?|numbers?|login|entry)|digit pins?|(?:enters?|types?|forg[eo]t|resets?|changes?) (?:an?|the|his|her|their|your|my) pins?(?! (?:on|colou?r|icon|position)\b)|register|registration|sessions?|access control|roles?|admin(?:s|istrators?)?|user accounts?|new accounts?|(?:creat(?:e|es|ed|ing)|mak(?:e|es|ing)) (?:(?:an?|the|your|their|his|her|my|our) )?(?:(?:own|free|new|customer|member|guest|staff) )?accounts?|set(?:s|ting)? up (?:an?|the|your|their) accounts?|open(?:s|ing)? (?:an?|your|their) accounts?|accounts? (?:is|are) created|account creation|personal (data|information|details)|national id|passport|salar(y|ies)|payroll|wages?|medical|patients?|health records?|bank (?:accounts?|details)|credit cards?|billing|checkout)\b|(?:^|[^\p{L}])[وف]?[بلك]?(?:ال|لل)?(?:دخول|[هحب]{0,2}[يتنأا]?(?:دخل|خش)(?:وا|ي)? (?:(?:(?:ال)?(?:موظف|مستخدم|عميل|عضو|زبون|طالب|مدير|ممرض|عامل|دكتور)\p{L}*|ال[أا]ول|لوحده|بس) )?(?:(?:(?:غير|[إا]لا) ب|ب|من غير |بدون )(?:ال)?CRED|(?:على |في )?حساب(?:ه|ها|هم|ك|ي))|(?<!تجرب[ةه] (?:ال)?)يوزر(?:ات|نيم)?(?! (?:فر[يى]?ند|[إا]كس))|لوج[- ]?[إا]?ن|لوج ?ين|(?:رقم|كود|رمز) (?:ال)?سر[يى]|(?:تحقق|تأكيد|توثيق|[أا]مان) (?:ال)?(?:(?:ب|من |على )خطوتين|ثنا[ئي]ي?)|تسجيل (?:ال)?خروج|سجل(?:وا|ي)? (?:ال)?خروج|خروج (?:من |على |ل|في )?(?:كل )?(?:ال)?[أا]جهز[ةه]|(?:[اإ]?قفل|[إا]نهاء|[إا]لغاء) (?:كل )?(?:ال)?جلسات (?:ال)?(?:مفتوح[ةه]|[أا]جهز[ةه]|مستخدمين|موظفين)|تسجيل (?:ال)?حساب(?:ات)?|(?:تسجيل|[هحب]{0,2}[يتنأا]?سجل(?:وا|ي)?) (?:(?:ال)?(?:موظف|مستخدم|عميل|عضو|زبون|طالب|مدير|ممرض|عامل|دكتور)\p{L}* )?(?:ب|من غير |بدون )(?:ال)?CRED|(?<=بال)بصم[ةه]|otp|لوج[- ]?[أا]وت|(?:[هحب]{0,2}[يتنأا]?(?:دخل|خش|فتح|قفل|سجل)(?:وا|ي)?|تسجيل) (?:\p{L}+ ){0,3}?بال ?pin(?! (?:على|في))|(?:[هحب]{0,2}[يتنأا]?(?:دخل|كتب|غير)|[إا]دخال|كتاب[ةه]|تغيير|نسي|كود|رمز|رقم) (?:ال ?)?pin(?! (?:على|في))|ب[يى]?رم[يى]?ش[يى]?ن(?:ز|ات)?|(?:صفح|شاش)[ةه] التسجيل|تسجيل (?:ال)?(?:(?:مستخدم|عضو|[أا]عضاء|عميل)\p{L}*|عملاء?)|[أا]دمن(?:ز|ين|ات)?|كلم(?:ة|ه|ات) (?:ال)?(?:سر|مرور)|باس ?وو?رد|(?:[إا]نشاء|[هح]?[يتنأا]نش[ئي]) (?:ال)?حساب(?:ات|ا)?|[هح]?[يتنأا]?(?:عمل|فتح)(?:وا)? حساب(?:ات|ا)? (?:قبل ما|بال[إا]يميل|بالموبايل|برقم|(?:ل|لل|ال|لكل |كل )?(?:موظف|مستخدم|عميل|عملا|عضو|[أا]عضاء|زبون|زباين|طالب|طلب[ةه]|مدير|ممرض|دكتور|شخص)\p{L}*)|حساب(?:ات)? (?:جديد(?:ة|ه)?|(?:ال)?مستخدم(?:ين)?)|صلاحي(?:ة|ه|ات)|بيانات (?:ال)?شخصي(?:ة|ه)|مرتبات|رواتب|راتب|رقم القومي|جوازات?|مرضى|سجلات (?:ال)?طبي(?:ة|ه)|بنكي(?:ة|ه)?|بطاق(?:ة|ات) (?:ال)?ائتمان|فواتير|فاتورة)(?:ها?|هم|كم?|ي|نا)?(?!\p{L})/.source.replaceAll('CRED',proof),'iu')

// The same letters in an ordinary sentence. "Logged in the list" writes something down, and "logged in" signs somebody in.
// `spot` is a place, a colour or a language after "in". The first line takes out points in time and accounts. `store` is a place where things are written.
const person='(?:users?|members?|customers?|visitors?|guests?|staff|students?|employees?|people|who|he|she|they)'
const spot=String.raw`(?! (?:the (?:first|last|next|same|whole|past|previous)|this|that|each|every|one) (?:\w+ )?(?:time|hour|day|week|month|year|morning|evening|night)s?\b)(?! \w+ (?:\w+ )?accounts?\b)(?! (?:the|an?|each|every) ${person}\b)`+
  String.raw`(?= (?:the|an?|its?|their|his|her|our|your|each|every|this|that|these|those|both|one|red|green|blue|black|white|gr[ae]y|orange|yellow|bold|front|brackets|hours|minutes|detail|full|English|Arabic|JSON|CSV|UTC|Excel|history|real time|order(?! to))\b)`
const store=String.raw`(?= (?:(?:the|an?|its|each|every|this|that|one) )?(?:\w+ )?(?:list|table|file|log|console|database|sheet|spreadsheet|row|column|history|folder|record)s?\b)`
const moment='after|before|once|when|while|until|without|if'
const ordinary=new RegExp([
  // Right after a person, or before the name of the product, it is a sign-in.
  String.raw`(?<!\b(?:${moment}|me|stay|stays|stayed|${person}|(?:the|an?|each|every|no) (?:user|member|customer|visitor) is|who (?:is|are|was|were)) )\b(?:logged|signed) in(?! (?:the|this|our|your|its) (?:app|site|website|portal|platform|system|browser)\b)`+spot,
  String.raw`(?<!\b(?:${moment}) )\blogged in`+store,
  String.raw`(?<!\b(?:${moment}|${person}) )\blog(?:s|ging) in`+store,
  String.raw`\b(?:changes?|errors?|visits?|times?|hours?|amounts?|calls?|events?|steps?|actions?|temperatures?|readings?|values?|orders?|messages?)(?: (?:is|are|was|were|gets?|must be))? logged in\b`,
  String.raw`\b(?:add|with|error|the) logging in`+spot,
  String.raw`\b(?:the|these|those|all|its|their|our|your|error|change|warning|minus|plus|show|view|filter|search|read|reading|open|clear|export|download) (?:logs|signs) in(?:to)?\b`,
  String.raw`\b(?:road|street|traffic|stop|shop|neon|safety|price|vital) signs (?:in|up)\b`,
  String.raw`\b(?:logged|logging|(?:the|an?|its) log) into`+store,
  String.raw`\b(?:log|sign)(?:s|ged|ed|ging|ing)? (?:(?:the|an?|each|every|new) )?${person} in`+store,
  String.raw`\b(?:server|access|system) logs in(?= (?:the|JSON|CSV|full|detail|order(?! to))\b(?! ${person}\b))`,
  String.raw`\b(?:logs|logging) in(?= order\b(?! to))`,
  // A paper is signed in a town, and a name is signed in a box.
  String.raw`\b(?:contracts?|forms?|documents?|receipts?|papers?) (?:is|are|was|were|must be) signed in\b|\bsigns in(?= the box\b)`,
  // Goods and cars come in too, a season begins, and visitors pay for a ticket. "An Arabic login page" is no car.
  String.raw`(?<!\p{L}|تسجيل (?:ال)?)[وف]?[بل]?(?:ال|لل)?دخول(?= (?:و(?:ال)?خروج )?(?:ال)?(?:بضاع[ةه]|بضا[يئ]ع|منتج(?:ات)?|صنف|[أا]صناف|شحن(?:[ةه]|ات)|كرتون[ةه]?|كراتين|عربيات|سيار[ةه]|سيارات|مخزون|مواد|خام(?:ات)?|رمضان|عيد|صيف|شتا|شتاء)(?!\p{L}))`,
  String.raw`(?<!\p{L})[وف]?[بل]?(?:تسجيل |(?:[هحب]{0,2}[يتنأا])?سجل(?:وا|ي)? )(?:ال)?خروج(?= (?:و(?:ال)?خروج )?(?:ال)?(?:طلبات|طلبي[ةه]|طلبيات|[أا]وردر(?:ات)?|بضاع[ةه]|بضا[يئ]ع|منتج(?:ات)?|صنف|[أا]صناف|شحن(?:[ةه]|ات)|كرتون[ةه]?|كراتين|عربيات|سيار[ةه]|سيارات|مخزون|مواد|خام(?:ات)?|رمضان|عيد|صيف|شتا|شتاء)(?!\p{L}))`,
  // The bill of a table is written down as well.
  String.raw`(?<!\p{L})تسجيل (?:ال)?حساب(?:ات)?(?= (?:ال)?(?:طاول|ترابيز|مصاريف|مصروف|[إا]يراد|مبيعات|شهر|يوم|[أا]سبوع))`,
  String.raw`(?<!\p{L})(?:عروض|عرض|خصومات|مع|قبل|موسم) دخول(?= (?:ال)?(?:مدارس|جامعات)(?!\p{L}))`,
  String.raw`(?<!\p{L})(?:ال)?(?:سعر|[أا]سعار|تذكر[ةه]|تذاكر|رسوم) (?:ال)?دخول(?!\p{L})|(?<!\p{L}|تسجيل (?:ال)?)(?:ال)?دخول (?:مجاني?|مجان[اًي]+|ببلاش)(?!\p{L})`,
  // A minus sign and a change log are things. The article shows it, and every other "sign in" or "log in" counts, also before a place.
  String.raw`\b(?:an?|the|each|every|its) (?:[a-z]+ )?(?:minus|plus|equals?|percent|currency|dollar|euro|pound|warning) sign (?:in|on)`+spot,
  String.raw`(?<!\b(?:after|before|on|make) )\b(?:an?|the|each|its) (?:change|error|activity|event|audit|update) log in`+spot
].join('|'),'giu')

// The author of a note is a name to show, and the Arabic word for permission is also in the expiry date of a product.
// An expiry date is free beside the name of a product. Alone, it and the author are free only in a sentence
// with no other words than these, which show and sort things. The lists name no people: "each user sees" can be a right.
const showing=/^(?:the|an?|of|each|every|all|its|and|or|with|by|in|on|under|above|below|beside|next|page|list|card|table|row|column|header|footer|shows?|displays?|lists?|sort(?:s|ed|ing)?|order(?:s|ed)?|filter(?:s|ed|ing)?|search(?:es|ing)?|group(?:s|ed)?|names?|titles?|dates?|years?|time|prices?|ratings?|genres?|photos?|pictures?|text|small|bold|gr[ae]y|notes?|books?|recipes?|articles?|posts?|stories|story|poems?|quotes?|comments?|news|songs?|authors?|authored|·)$/iu
const goods='(?:و|ب|ل)?(?:ال|لل)?(?:منتج|صنف|[أا]صناف|دوا(?!م)|[أا]دوي|سلع|بضاع|[أا]كل|طعام|خام|عبو|علب)\\p{L}*'
const listing=new RegExp('^(?:'+goods+'|و?(?:ال)?(?:كل|لكل|في|فيه|فيها|على|مع|معاه|معاها|تحت|جنب|حسب|عرض|يعرض|تعرض|بيعرض|يظهر|تظهر|بيظهر|بتظهر|ترتيب|مترتب[ةه]?|فلتر[ةه]?|تاريخ|تواريخ|انتهاء|صلاحي[ةه]|[إا]نتاج|[اإ]سم|سعر|كمي[ةه]|صور[ةه]|قايم[ةه]|جدول|صفح[ةه]|عمود|صف)|·)$','iu')
const expiry=new RegExp('(?:تاريخ|تواريخ) (?:انتهاء )?الصلاحي[ةه](?!\\p{L})','giu')
const dated=new RegExp('(?:(?:تاريخ|تواريخ) (?:انتهاء )?|انتهاء )صلاحي[ةه](?= (?:كل )?'+goods+')|(?<!\\p{L})'+goods+' (?:ال)?منتهي[ةه]? الصلاحي[ةه](?!\\p{L})','giu')
// A limit in another sentence may be about the author, and an author who can do something is a person with a right.
const limit=/\b(?:only|except|unless|nobody|no one|none|else|other people|others|own|person)\b|\bauthors? (?:can|sees?|sorts?|filters?|shows?|lists?)\b|\bshow(?:s|ing)? (?:(?:an?|the|each|every|all) )?authors?\b(?! (?:of|names?)\b)|(?<!\p{L})(?:بس|فقط|محدش|غير|[إا]لا|ممنوع)(?!\p{L})/iu
const free=(text,words,rule)=>text.replace(/[^.;؛!?؟·\n]+/g,part=>part.trim().split(/[\s,،"]+/).filter(Boolean).every(word=>words.test(word))?part.replace(rule,'·'):part)
// The text without its ordinary sentences. A dot stands in their place and keeps the words around it apart.
export const plain=text=>{
  const rest=text.replace(ordinary,'·')
  return limit.test(text)?rest:free(free(rest.replace(dated,'·'),showing,/\bauthor(?:s|ed)?\b/giu),listing,expiry)
}

// A report on any page may also name the admin screen, and any author or expiry date.
const everyday=/\bauthor(?:s|ed)?\b|\badmin(?:s|istrators?)?(?=[ -](?:screen|page|panel|dashboard)s?\b)|(?:شاش|صفح|لوح)[ةه] (?:(?:ال)?تحكم )?(?:ال)?[أا]دمن(?!\p{L})|(?:(?:تاريخ|تواريخ)(?: انتهاء)? (?:ال)?|(?:انتهاء|منتهي[ةه]?) ال)صلاحي[ةه]/giu
// The words of a task that can hold it back. Code, guides and reports follow one list, because each of them tells how the work is done.
export function subject({owner,title,acceptance,topics}){
  const [name,terms]=[title,acceptance??''].map(text=>without(text,topics))
  // The title and the acceptance are two texts, so "a warning sign" and "On a phone" do not become "sign on".
  if(!['qa-engineer','code-reviewer'].includes(owner))return plain(name+' · '+terms)
  // The acceptance of a report may also say role and session, as in the role of a button.
  return plain(name+' · '+terms.replace(/\b(?:roles?|sessions?)\b/giu,'·')).replace(everyday,'·')
}

// Decisions that stay with the owner whatever the reviewers say.
export function reserved(task,brief){
  if(['security-engineer','database-engineer','devops-engineer'].includes(task.owner))
    return {'security-engineer':'access','database-engineer':'database','devops-engineer':'operations'}[task.owner]
  if(['software-architect','cto'].includes(task.owner)&&!agreed(task.title))return 'technology'
  return guarded.test(subject(task))||risky(task,brief)?'sensitive':''
}

// A later request of the owner can turn ordinary work into sensitive work. Uploading, accepting and choosing a model all ask here.
// Code also waits when it follows a document that became sensitive, because the request reaches the code through it.
export function held(task,brief,item,tasks,items){
  const own=reserved(task,brief)
  if(own||item?.guarded)return own||'sensitive'
  if(!coder(task)||!items.some(e=>e.guarded))return ''
  const before=ancestors(task,tasks)
  return items.some(e=>e.guarded&&before.has(e.id)&&!coder(tasks.find(t=>t.id===e.id)))?'sensitive':''
}

// Small work: one page made by one developer, then one tester. Nothing in it belongs to the owner's own decisions.
// Checked again whenever it matters, so another task or a guarded word brings the full reviews back.
export function small(tasks,brief){
  const [page,test]=tasks
  return tasks.length===2&&page.owner==='frontend-developer'&&!page.after.length&&test.owner==='qa-engineer'&&test.after.length===1&&test.after[0]===page.id&&
    tasks.every(t=>!reserved(t,brief))
}

// Steps that use a request. The others are done by the Office itself.
const paid=['draft','retry','revise','review']
// Two tasks may run together when neither one reads the work of the other, directly or through a third task.
export function apart(a,b,tasks){
  const reads=id=>ancestors(tasks.find(t=>t.id===id),tasks)
  return a!==b&&!reads(a).has(b)&&!reads(b).has(a)
}

// The owner sees the look before anyone builds it.
const taste=task=>task.owner==='ui-ux-designer'

// Group defects by the developer task that has to fix them. Null means the report does not say which.
function assign(defects,sources){
  const groups=new Map()
  for(const {task,text} of defects){
    const id=sources.includes(task)?task:sources.length===1?sources[0]:''
    if(!id)return null
    groups.set(id,[...groups.get(id)??[],text])
  }
  return [...groups].map(([task,texts])=>({task,count:texts.length,finding:texts.map((s,i)=>(i+1)+'. '+s).join('\n').slice(0,2600)}))
}

// Work that runs or still waits for its turn is not a question. A failed one is, even while other work goes on.
export function underway(task,queue){
  const rows=queue.filter(row=>row.id===task)
  return rows.some(row=>row.live)||rows.length>0&&!rows.some(row=>row.over)
}

// Pure decision step. `items` are status rows, so stale votes and changed files are already excluded.
// `true` stands for a revision without checks.
const terms=tests=>checksKey(tests)||true
// `last` is the review of the whole project. `idle` marks a team that does not run, so nothing waits for a review that nobody starts.
export function assess({tasks,brief,items,recovery=[],tries={},polls={},known={},hub={},workshop=false,short=false,stopped=false,idle=false,last,spare=0,retries}){
  const byId=new Map(items.map(item=>[item.id,item]))
  const failures=new Map(recovery.map(row=>[row.id,row]))
  const usable=new Set(),moves=[],asks=[],ready=[]
  const done=new Set(tasks.filter(t=>t.status==='done').map(t=>t.id))
  const {mode='off',published={},refused={},approved={}}=hub
  // The build check needs something it can run, in this delivery or in earlier code of the project.
  const project=mode!=='off'&&tasks.some(t=>coder(t)&&byId.get(t.id)?.files.some(name=>/(^|\/)package\.json$|\.(csproj|sln|html?|[cm]?js|py)$/i.test(name)))
  // Files that no automatic check can compile or open always need the owner.
  const supported=/(^|\/)(LICENSE|\.gitignore|\.editorconfig)$|\.([cm]?[jt]sx?|vue|svelte|s[ac]ss|less|html?|cs|cshtml|razor|csproj|slnx?|py|md|txt|css|json|svg|csv|toml|lock)$|openapi\.ya?ml$/i
  const checkable=item=>project&&item.files.every(name=>supported.test(name))
  // An upload approval covers one revision with exactly the checks that go with it.
  const testsOf=t=>wanted(t,tasks,byId,known)
  const allowed=(t,item)=>refused[item.folder]||mode==='auto'&&!held(t,brief,item,tasks,items)||approved[item.folder]===terms(testsOf(t))
  const send=(t,{folder},ask,move)=>{
    if(!t.after.every(id=>done.has(id)))return
    const tests=testsOf(t)
    if(refused[folder])ask('publish',refused[folder])
    else move('publish',tests.length?{tests}:{})
  }
  // Each set of acceptance checks is a separate build of the same files, with its own polls.
  const pollOf=item=>item.folder+(item.ciUpload?'|'+item.ciUpload:'')
  const correcting=t=>retesting(t,tasks,byId)
  // The board keeps what the last finished build carried, even when a later upload was refused.
  const ranOf=t=>t.ci?.checks??''
  const recordedOf=t=>recorded(t,tasks,byId)
  // The checks that failed are no longer the ones on record, so their result says nothing about the page.
  const disputed=t=>!!ranOf(t)&&![checksKey(testsOf(t)),checksKey(recordedOf(t))].includes(ranOf(t))
  const waiting=item=>item.ciCheck&&(polls[pollOf(item)]??0)<bounds.polls
  // The tester's approved checks run on the uploaded page before anyone reads further. True when they still have to.
  const proving=(t,item,ask,move)=>{
    if(!coder(t)||mode==='off'||!['passed','failed'].includes(item.ci))return false
    if(item.ci==='failed'&&item.ciCode!=='acceptance'||correcting(t))return false
    // A tester may also have removed the checks that failed. Then the page needs a plain build again.
    const key=checksKey(testsOf(t)),removed=item.ci==='failed'&&disputed(t)&&!openDefects(t,tasks,byId,known)
    if(key===ranOf(t)||!key&&!removed)return false
    if(allowed(t,item))send(t,item,ask,move)
    else ask('publish')
    return true
  }
  // Work that an untrusted failure opened costs nothing before the owner agrees to it.
  const doubted=new Set(tasks.flatMap(t=>heldBack(t.ci)))
  for(const t of tasks){
    if(done.has(t.id)){usable.add(t.id);continue}
    const item=byId.get(t.id),failure=failures.get(t.id)
    // An upload answer names these checks, so it never covers a list that the owner did not see.
    const carried=item&&coder(t)&&mode!=='off'?testsOf(t):[]
    const ask=(kind,detail,extra)=>asks.push({task:t.id,owner:t.owner,kind,folder:item?.folder??'',...(detail?{detail}:{}),
      ...(carried.length?{checks:checksKey(carried),...(checksKey(carried)===ranOf(t)?{}:{tests:carried})}:{}),...extra})
    if(doubted.has(t.id)){ask('doubt');continue}
    // A failed check can also mean that the check is wrong. Only the owner decides that.
    const retest=item?.ciCode==='acceptance'&&item.ciFailed?.length?{retest:true}:undefined
    const move=(action,extra={})=>{
      const key=[action,t.id,item?.folder??'',item?.votes.length??0,failure?.attempts??0,...(extra.tests?[checksKey(extra.tests)]:[])].join('|')
      // The same step twice without progress is not a plan. Bring it to the owner.
      if((tries[key]??0)>=2)ask('stuck','repeat',retest)
      else moves.push({action,task:t.id,key,...extra})
    }
    if(!t.after.every(id=>usable.has(id)))continue
    if(!item){
      if(t.status==='waiting'&&!(t.reason==='Review saved kickoff reply'&&!t.after.length))ask('held',t.reason)
      else if(failure?.reason==='pending')ask('uncertain')
      else if(failure&&(failure.attempts>=retries||!recoverable.includes(failure.reason)))ask('stuck',failure.reason)
      else move(failure?'retry':'draft')
      continue
    }
    if(t.status!=='waiting'||t.reason!=='Review '+item.folder){ask('held',t.reason??t.status);continue}
    const rejected=item.votes.filter(v=>v.verdict==='changes')
    // What the owner asked for replaces this version, so a failed build of it decides nothing any more.
    const asked=rejected.some(v=>v.role==='owner')
    // The fault can be in what somebody else changed, so such a result starts nothing by itself. What reviewers found still counts.
    const doubt=item.ci==='failed'&&item.ciLoose&&!(item.ciCode==='acceptance'&&correcting(t))
    if(doubt&&!item.stale&&!rejected.length){
      const again=coder(t)&&mode!=='off',opened=tasks.some(x=>x.id===t.ci?.followup&&x.status!=='done')
      // The owner asked for one more build of these files. Its result comes back to them in the same way.
      if(again&&!published[item.folder]&&approved[item.folder]===terms(testsOf(t))){send(t,item,ask,move);continue}
      ask('build',item.ciCode,{...retest,...(again?{rebuild:true}:{}),...(t.ci?.action==='investigate'&&!opened?{investigate:true}:{})})
      continue
    }
    if(item.ci==='failed'&&!doubt&&!item.stale&&!asked){
      if(!rejected.length&&proving(t,item,ask,move))continue
      // The owner sent the checks themselves back to the tester. The page waits for the corrected list.
      if(item.ciCode==='acceptance'&&disputed(t)&&rejected.length&&!correcting(t)){
        if((item.revisions??0)<retries)move('revise',{from:rejected.map(v=>v.role),disputed:true})
        else ask('stuck','revisions')
        continue
      }
      if(item.ciCode==='acceptance'&&(correcting(t)||disputed(t))){usable.add(t.id);continue}
      if(t.ci?.action==='rework'&&(item.ciAttempts??0)<retries&&(item.revisions??0)<retries)move('revise',{from:['ci']})
      else ask(t.ci?.action==='rework'?'stuck':'build',item.ciCode,retest)
      continue
    }
    if(item.stale||rejected.length){
      // New inputs come from upstream work that has its own limit, so they do not use up this one.
      // A check that is being corrected says nothing about the page either.
      const wrong=doubt||item.ci==='failed'&&item.ciCode==='acceptance'&&(correcting(t)||disputed(t))
      if(item.stale||(item.revisions??0)<retries)move('revise',{from:item.stale?['inputs']:rejected.map(v=>v.role),...(wrong?{disputed:true}:{})})
      else ask('stuck','revisions')
      continue
    }
    const buildable=checkable(item)
    const missing=item.required.filter(role=>!item.votes.some(v=>v.role===role))
    // Linking adds a reviewer. The free build answers first, so a failure costs no review.
    if(missing.length&&item.ci==='pending'&&published[item.folder]&&waiting(item)){
      moves.push({action:'build',task:t.id,key:'',poll:pollOf(item)});continue
    }
    // On the short path the report of the tester is this review. It starts from the page as it is, and a clean one leaves its approval here.
    // A report that needs a reviewer itself says nothing about the page until that one agrees.
    const report=stopped&&missing.length||short&&missing.join()==='qa-engineer'?tasks.find(x=>x.owner==='qa-engineer'&&tested(x,tasks).includes(t.id)&&x.status!=='done'):undefined
    if(report){
      const written=byId.get(report.id),listed=!!written?.defects?.length&&!known[written.folder]
      const unread=written&&(written.votes.some(v=>v.verdict==='changes')||written.required.some(role=>!written.votes.some(v=>v.role===role)))
      // A mandate that stopped still shows the owner what its report found.
      if(stopped?written?.sole&&!written.stale&&listed:!written||written.stale||unread||listed){usable.add(t.id);continue}
    }
    if(missing.length){move('review',{roles:missing});continue}
    if(item.sql&&item.sql.status!=='passed'){ask('sql');continue}
    if(item.ci&&item.ci!=='passed'){
      if(buildable&&coder(t)&&!published[item.folder]){
        // Approval of one sensitive revision never covers the next one.
        if(allowed(t,item))send(t,item,ask,move)
        else ask('publish')
      }else if((mode==='off'||buildable||!coder(t))&&waiting(item))moves.push({action:'build',task:t.id,key:'',poll:pollOf(item)})
      else ask('build')
      continue
    }
    if(proving(t,item,ask,move))continue
    const sources=tested(t,tasks)
    // Without an approved direction nobody has shown the owner how it looks. A passing build cannot answer that.
    const unseen=item.workshop&&coder(t)&&item.files.some(name=>/\.html?$/i.test(name))&&![...ancestors(t,tasks)].some(id=>taste(tasks.find(x=>x.id===id)))
    const kind=(workshop&&item.workshop&&taste(t)?'design':'')||held(t,brief,item,tasks,items)||(!t.acceptance?.trim()?'criteria':!item.votes.length&&!(short&&sources.length)?'evidence':
      sources.length&&!item.defects?'unlisted':documents(t,item)||item.ci==='passed'&&!item.ciLoose?unseen?'look':
        // Reviewers approved the last allowed version and still named a fault. It is shown, never dropped.
        item.votes.some(v=>v.defects)?'remarks':'':'code')
    const open=sources.length&&!known[item.folder]?item.defects??[]:[]
    if(open.length){
      const fixes=assign(open,sources)
      const current=x=>{
        const task=tasks.find(t=>t.id===x.task),source=byId.get(x.task)
        // Small work gets one correction. After that a second opinion is worth more than another round.
        return task.status==='waiting'&&source&&task.reason==='Review '+source.folder&&(source.revisions??0)<(short||stopped?Math.min(1,retries):retries)
      }
      if(fixes&&fixes.every(current))move('return',{fixes})
      else ask('defects',undefined,{defects:open.map(d=>d.text),fixable:!!fixes&&fixes.every(x=>byId.has(x.task))})
      continue
    }
    // A build costs no AI request, so it runs before the paid tests of the same code.
    // Sending the same files again would only turn a change by somebody else into proof.
    if(kind==='code'&&mode==='auto'&&!item.ciLoose&&buildable&&coder(t)&&!refused[item.folder]&&t.after.every(id=>done.has(id))){send(t,item,ask,move);continue}
    // Reviewed work that only lacks a build can feed the next task. Owner choices cannot.
    if(['','code','look','remarks'].includes(kind))usable.add(t.id)
    ready.push({t,kind,ask,move})
  }
  // Everything is made and reviewed. Before anyone accepts the rest, one reviewer reads all parts together.
  const over=done.size===tasks.length
  if(workshop&&!short&&!stopped&&!moves.length&&!asks.length&&ready.length+done.size===tasks.length&&separate(tasks,byId)){
    const now=mark(tasks,byId),read=last?.mark===now,open=read?last.findings:[],anchor=tasks.at(-1).id
    const key=action=>[action,open[0]?.task??anchor,now].join('|'),tried=action=>tries[key(action)]??0
    const result=(moves,asks=[])=>({moves,asks,usable:[...usable].filter(id=>!done.has(id)),done:false})
    if(open.length){
      const ids=[...new Set(open.map(f=>f.task))]
      const free=id=>returnable(id,tasks,byId,false)&&(byId.get(id).revisions??0)<retries
      if(!idle&&!last.sent&&!tried('mend')&&spare>=mendCost(ids,tasks,byId)&&ids.every(free))return result([{action:'mend',task:open[0].task,key:key('mend')}])
      const first=byId.get(open[0].task)
      return result([],[{task:open[0].task,owner:tasks.find(t=>t.id===open[0].task).owner,kind:'parts',folder:first.folder,set:last.id,
        defects:open.map(f=>f.task+(f.with==='idea'?'':' + '+f.with)+': '+f.text),fixable:ids.every(id=>returnable(id,tasks,byId,true))}])
    }
    // A review that failed twice must not hold finished work. The log and the end of the project say that it is missing.
    if(!read&&!idle)return result([{action:tried('last')>=2?'skip':'last',task:anchor,key:key('last'),mark:now,over}])
  }
  // Finished code waits for the tests that cover it, unless those tests are stopped themselves.
  const before=new Map(tasks.map(t=>[t.id,ancestors(t,tasks)]))
  const waits=({t,kind})=>developer(t)&&['','code','look','remarks'].includes(kind)
  const settle=({t,kind,ask,move})=>{
    const item=byId.get(t.id),open=checkable(item)&&coder(t)&&['code','sensitive'].includes(kind)&&item.ci!=='passed'
    // Sensitive code is uploaded only after the owner approves that revision.
    // Recorded checks that did not run on this revision are missing evidence, not a pass.
    const list=recordedOf(t),unrun=coder(t)&&mode!=='off'&&item.ci==='passed'&&list.length>0&&ranOf(t)!==(checksKey(testsOf(t))||'none')?{unrun:true,tests:list}:undefined
    if(open&&allowed(t,item))send(t,item,ask,move)
    else if(unrun)ask(kind||'unproven',undefined,unrun)
    else if(kind)ask(kind,undefined,open&&t.after.every(id=>done.has(id))?{publish:true}:undefined)
    else if(t.after.every(id=>done.has(id)))move('accept')
  }
  ready.filter(row=>!waits(row)).forEach(settle)
  const halted=new Set(asks.filter(a=>a.kind!=='defects').map(a=>a.task))
  for(const row of ready.filter(waits)){
    const tests=tasks.filter(x=>before.get(x.id).has(row.t.id)&&!usable.has(x.id)&&tested(x,tasks).length)
    if(!tests.some(x=>![x.id,...before.get(x.id)].some(id=>halted.has(id))))settle(row)
  }
  const place=id=>tasks.findIndex(t=>t.id===id)
  asks.sort((a,b)=>place(a.task)-place(b.task))
  // A second upload would replace the commit that the current build is checking.
  if(moves.some(m=>m.action==='build'))for(let i=moves.length;i--;)if(moves[i].action==='publish')moves.splice(i,1)
  moves.sort((a,b)=>order.indexOf(a.action)-order.indexOf(b.action))
  return {moves,asks,usable:[...usable].filter(id=>!done.has(id)),done:tasks.length>0&&over}
}

const forgetPolls=(data,folder)=>{data.polls=Object.fromEntries(Object.entries(data.polls??{}).filter(([key])=>key.split('|')[0]!==folder))}

export function registerMandates({check,tag,safe,host,now=Date.now,interval=30000}){
  const live=new Set(),timers=new Map()
  let closed=false
  const load=id=>existsSync(path(file(id)))?json(file(id)):null
  const save=(id,update)=>change(file(id),data=>{update(data);data.log=(data.log??[]).slice(-bounds.log)},{})
  const note=(id,entry)=>save(id,data=>{(data.log??=[]).push({at:now(),...entry})})
  const project=id=>{
    const data=validate(board())
    return {id,data,brief:data.projects.find(p=>p.id===id)?.brief??'',tasks:data.tasks.filter(t=>t.project===id)}
  }
  // The approved work: a different brief, repository or task list needs a new approval.
  function scopeOf(id,added){
    const {data,tasks}=project(id)
    const {brief,repo,archived,decisions,path:way}=data.projects.find(p=>p.id===id)??{}
    return tag([id,brief,repo??'',archived===true,tasks.filter(t=>t.id!==added).map(t=>[t.id,t.title,t.owner,t.after,t.acceptance??'',...(t.maker?[t.maker]:[]),...(t.topics?[t.topics]:[])]),...(decisions?[decisions]:[]),...(way?[way]:[])])
  }
  // Work that may take the short path: small, made in the workshop, and without a later request of the owner about guarded work.
  const could=(data,id,items)=>{
    const p=data.projects.find(p=>p.id===id)
    if(p?.path!=='short')return false
    const tasks=data.tasks.filter(t=>t.project===id),page=items.find(e=>e.id===tasks[0]?.id)
    return (!page||!!page.workshop)&&!items.some(e=>e.guarded)&&small(tasks,p.brief)
  }
  const fits=(data,id,items=host.items(id))=>load(id)?.workshop===true&&could(data,id,items)
  // Only a running mandate works this way. After it, the usual reviews apply to a page that has no approval yet.
  const short=(data,id)=>{
    const items=host.items(id)
    if(!fits(data,id,items))return false
    if(strict(id))return true
    const task=data.tasks.find(t=>t.project===id),page=items.find(e=>e.id===task.id)
    return !!page&&reviewState(task,page,tag,projectScope(data,id)).votes.some(v=>v.role==='qa-engineer'&&v.verdict==='approve')
  }
  const running=(record,id)=>record?.state==='active'&&live.has(id)&&record.expires>now()
  const strict=id=>live.has(id)&&running(load(id),id)
  const measure=(id,report,record)=>{
    const {data,tasks,brief}=project(id),way=short(data,id)
    return assess({short:way,stopped:!way&&fits(data,id),tasks,brief,items:report.items,recovery:report.recovery,tries:record.tries,polls:record.polls,known:record.known,
      last:record.last,idle:!running(record,id),spare:record.limit-record.used,
      hub:{mode:githubSettings().mode==='off'?'off':record.github,published:record.published,refused:record.refused,approved:record.approved},workshop:record.workshop===true,retries:report.retryLimit})
  }

  function view(id,report){
    const record=load(id)
    const hub=githubSettings(),linked=board().projects.find(p=>p.id===id)?.repo??''
    const offer={github:{...hub,repo:linked,name:id},scope:scopeOf(id),requests:bounds.requests,days:bounds.days,short:could(board(),id,host.items(id)),workshop:host.workshop(),local:localProviders(),cloud:localModels().filter(m=>m.cloud).map(m=>'local:'+m.model)}
    if(!record)return {state:'none',offer,closing:host.using(id)}
    // An answer that was still waiting when the Office closed is used as soon as somebody opens its project.
    if(record.answers?.length&&!timers.has(id))later(id)
    const {state,reason,limit,used,antigravity,local,opus,workshop=false,created,expires,log,github='off',repo=''}=record
    const open=running(record,id)
    const plan=measure(id,report,record)
    return {offer,...(record.last?{last:{unread:!!record.last.unread,open:record.last.findings.length,left:record.last.left?.length??0}}:{}),limit,used,antigravity,local,opus,workshop,created,expires,log:log.slice(-60),github:hub.mode==='off'?'off':github,repo,
      uploads:linked?Object.fromEntries(Object.entries(record.published??{}).map(([folder,sha])=>[folder,linked+'/commit/'+sha])):{},
      state:state!=='active'?state:open?'active':'paused',
      // A restart never continues by itself. The owner presses continue.
      reason:state==='active'&&!open?(record.expires>now()?'restart':'expired'):reason,
      // Another project may hold the Office for a while. After a stop, the last request of this one may still be closing.
      turn:open&&host.occupied()&&!host.using(id),closing:!open&&host.using(id),
      phase:!open?'':host.busy(id)?'working':plan.moves.some(m=>m.action!=='build')?'working':plan.moves.length?'building':plan.asks.length?'owner':'working',
      asks:plan.asks.filter(a=>!record.answers?.some(x=>x.task===a.task)&&!(host.busy(id)&&underway(a.task,report.queue))),answers:(record.answers??[]).map(a=>({task:a.task,action:a.action}))}
  }

  function later(id,ms=0){
    if(closed)return
    clearTimeout(timers.get(id))
    timers.set(id,setTimeout(()=>{timers.delete(id);void advance(id)},ms))
  }
  function pause(id,reason){
    live.delete(id)
    clearTimeout(timers.get(id))
    save(id,data=>{data.state='paused';data.reason=reason})
    note(id,{kind:'pause',reason})
  }

  // Reopening keeps the files.
  function reopen(id,task,folder){
    reviseTasks(data=>{
      const local=data.tasks.filter(t=>t.project===id)
      const items=new Map(host.record(id).items.map(e=>[e.id,e]))
      const back=new Set([task])
      for(const t of local)if(t.status==='done'&&t.after.some(x=>back.has(x)))back.add(t.id)
      for(const t of local.filter(t=>back.has(t.id))){
        const own=items.get(t.id)
        // The owner may reopen a delivery they accepted. Later work they accepted still blocks it.
        check(own&&t.status==='done'&&(t.id===task?own.folder===folder&&acceptedAs(t.result,folder):
          t.result?.startsWith('Orchestrator accepted '+own.folder+' ')),409)
        t.status='waiting'
        t.reason='Review '+own.folder
        delete t.result
      }
    },hooks)
  }

  // Sends every finding of the last review to the maker that has to change something.
  // `fresh` is an answer of the owner. It allows new corrections, also one that the next look sends by itself.
  function mend(id,fresh){
    const {last}=load(id),groups=grouped(last.findings)
    for(const {task,finding,...others} of groups){
      const {folder}=host.record(id).items.find(e=>e.id===task)
      if(board().tasks.find(t=>t.id===task).status==='done')reopen(id,task,folder)
      object(id,task,folder,{role:'coordinator',provider:last.provider,finding,...(others.with.length?{with:others.with}:{})},fresh)
    }
    save(id,data=>{data.last.sent=!fresh})
    return groups
  }

  // Records why a delivery must change. The usual revision step then picks it up.
  // `wish` marks the owner's own words. Every later review and correction of the task gets them too.
  function object(id,task,folder,vote,fresh,wish=false){
    const record=host.record(id)
    const entry=record.items.find(e=>e.id===task)
    const data=board(),current=data.tasks.find(x=>x.id===task)
    check(entry&&entry.folder===folder&&current.status==='waiting'&&current.reason==='Review '+folder,409)
    const {signature,votes}=reviewState(current,entry,tag,projectScope(data,id))
    // Two wishes for one version are one longer wish. The second never replaces the first.
    const said=vote.role==='owner'&&votes.find(v=>v.role==='owner')?.finding
    const finding=said?[...new Set([said,vote.finding].flatMap(s=>s.split('\n')))].join('\n'):vote.finding
    check(!said||finding.length<=bounds.wish)
    entry.signature=signature
    entry.votes=[...votes.filter(v=>v.role!==vote.role),{...vote,finding,verdict:'changes'}]
    if(fresh){entry.revisions=0;delete entry.ciAttempts}
    if(wish)entry.asked=[...(entry.asked??[]),{at:Date.now(),text:vote.finding}].slice(-4)
    // Work that became guarded stays guarded, also after the request itself left the list.
    if(wish&&reserved({owner:'frontend-developer',title:vote.finding,acceptance:'',topics:current.topics},''))entry.guarded=true
    host.persist(id,record)
  }

  // No list of words is complete, so the owner can hold work themselves. This comes before the change, so a change that
  // cannot be made, or another answer in its place, never loses it.
  function guard(id,task){
    const record=host.record(id),entry=record.items.find(e=>e.id===task)
    if(!entry||entry.guarded)return
    entry.guarded=true
    host.persist(id,record)
  }

  function apply(id,{action,task,folder,note:text,checks='',version='',set='',hold=false}){
    const t=board().tasks.find(t=>t.id===task&&t.project===id)
    check(t,409)
    if(hold)guard(id,task)
    const touched=[task]
    let over=false
    if(action==='accept')host.accept(id,task,folder,'Owner')
    // The build on record belongs to the version that was replaced. An old upload or approval never covers this return.
    else if(action==='restore')host.restore(id,task,folder,version,()=>save(id,data=>{
      for(const key of ['approved','refused','published','known'])if(data[key])delete data[key][version]
      forgetPolls(data,version)
    }))
    else if(action==='retry'){
      const record=host.record(id)
      check(t.status!=='done',409)
      if(record.recovery?.some(f=>f.id===task)){
        record.recovery=record.recovery.filter(f=>f.id!==task)
        host.persist(id,record)
      }
    }else if(action==='publish'){
      const item=host.record(id).items.find(e=>e.id===task)
      check(coder(t)&&item?.folder===folder&&t.status==='waiting'&&t.reason==='Review '+folder&&load(id).github!=='off'&&githubSettings().mode!=='off',409)
      const items=new Map(host.status(id).items.map(e=>[e.id,e]))
      const tests=wanted(t,project(id).tasks,items,load(id).known),agreed=terms(tests)
      check(checksKey(tests)===checks,409)
      save(id,data=>{
        (data.approved??={})[folder]=agreed
        for(const key of ['refused','published'])if(data[key])delete data[key][folder]
        forgetPolls(data,folder)
      })
    }else if(action==='drop'){
      // The investigation is no longer needed. It has made nothing yet, so closing it costs and loses nothing.
      check(folder===''&&!host.record(id).items.some(e=>e.id===task),409)
      reviseTasks(data=>{
        const own=data.tasks.find(x=>x.id===task&&x.project===id)
        check(own.status!=='done'&&data.tasks.some(x=>x.project===id&&heldBack(x.ci).includes(task)),409)
        own.status='done'
        own.result='Owner closed this investigation as not needed. Nothing was made'
        delete own.reason
      },hooks)
    }else if(action==='investigate'){
      // The owner has read the build. Either an investigation it opened may start now, or one is opened for them.
      const before=scopeOf(id)
      const opened=reviseTasks(data=>{
        const tasks=data.tasks.filter(x=>x.project===id),own=tasks.find(x=>x.id===task),source=tasks.find(x=>heldBack(x.ci).includes(task))
        check(own.status!=='done'&&folder===(host.record(id).items.find(e=>e.id===task)?.folder??''),409)
        if(source){
          const {ci}=source,rest=heldBack(ci).filter(x=>x!==task)
          delete ci.hold
          if(rest.length)ci.hold=rest
          if(ci.followup===task)ci.allowed=task
          return
        }
        check(own.status==='waiting'&&own.reason==='Review '+folder&&own.ci?.status==='failed'&&loose(own.ci)&&own.ci.action==='investigate'&&
          !tasks.some(x=>x.id===own.ci.followup&&x.status!=='done'),409)
        return own.ci.followup=own.ci.allowed=investigate(data,own)
      },hooks)
      // The approval covers this one task. Any other change of the project still needs its own.
      if(opened&&before===load(id).scope)save(id,data=>{data.scope=scopeOf(id)})
    }else if(action==='retest'){
      const tasks=project(id).tasks,record=host.record(id),items=new Map(record.items.map(e=>[e.id,e]))
      check(items.get(task)?.folder===folder&&t.ci?.status==='failed'&&t.ci.failure?.code==='acceptance',409)
      const wrong=corrections(t,tasks,items,t.ci.failure.checks??[])
      check(wrong.length,409)
      for(const {tester,finding} of wrong){
        const {folder:report}=items.get(tester)
        if(tasks.find(x=>x.id===tester).status==='done')reopen(id,tester,report)
        object(id,tester,report,{role:'owner',provider:'owner',finding},true)
        touched.push(tester)
      }
    }else if(['mend','leave'].includes(action)){
      const record=load(id),tasks=project(id).tasks,items=new Map(host.record(id).items.map(e=>[e.id,e])),{last}=record
      check(last?.findings.length&&last.id===set&&last.mark===mark(tasks,items)&&last.findings[0].task===task&&items.get(task).folder===folder,409)
      if(action==='leave')save(id,data=>{
        data.last.left=[...data.last.left??[],...last.findings.map(f=>f.text)].slice(-12)
        data.last.findings=[]
      })
      else{
        check(last.findings.every(f=>returnable(f.task,tasks,items,true)),409)
        touched.push(...mend(id,true).map(x=>x.task))
      }
    }else if(['fix','known'].includes(action)){
      const record=host.record(id),report=record.items.find(e=>e.id===task)
      check(report?.folder===folder&&t.status==='waiting'&&t.reason==='Review '+folder,409)
      over=action==='known'&&!!host.status(id).items.find(e=>e.id===task)?.remark
      check(report.defects?.length||over,409)
      if(action==='known'){
        host.settle(id,task)
        save(id,data=>{(data.known??={})[folder]=true})
      }
      else{
        const fixes=assign(report.defects,tested(t,project(id).tasks))
        check(fixes?.every(x=>record.items.some(e=>e.id===x.task)),409)
        report.revisions=0
        host.persist(id,record)
        for(const {task:source,finding} of fixes){
          const own=record.items.find(e=>e.id===source)
          if(board().tasks.find(x=>x.id===source).status==='done')reopen(id,source,own.folder)
          if(report.guarded)guard(id,source)
          object(id,source,own.folder,{role:'tester',provider:report.provider,finding},true)
          touched.push(source)
        }
      }
    }else{
      if(t.status==='done')reopen(id,task,folder)
      // An explicit owner instruction starts a fresh, still bounded set of revisions.
      object(id,task,folder,{role:'owner',provider:'owner',finding:text},true,true)
    }
    save(id,data=>{
      data.answers=(data.answers??[]).filter(a=>a.task!==task)
      for(const field of ['tries','spoiled'])data[field]=Object.fromEntries(Object.entries(data[field]??{}).filter(([key])=>!touched.includes(key.split('|')[1])))
      for(const x of touched)if(data.asked)delete data.asked[x]
      data.log.push({at:now(),kind:'answer',task,action,...(over?{reason:'remark'}:{}),...(text?{detail:text}:{})})
    })
  }

  async function build(id,move,report){
    const item=report.items.find(e=>e.id===move.task),{folder}=item
    const first=!load(id).polls?.[move.poll]
    save(id,data=>{(data.polls??={})[move.poll]=(data.polls[move.poll]??0)+1})
    if(first)note(id,{kind:'build',task:move.task})
    let result
    try{result=await host.checkBuild(id,move.task,folder,true)}catch{/* Not finished or unavailable. Poll again within the limit. */}
    if(!result)return false
    note(id,{kind:'built',task:move.task,reason:result.status,detail:result.failure?.code,...(item.ciUpload?{tests:item.tests.length,failed:result.failure?.checks?.length}:{})})
    // Only the investigation opened by this result may extend the approved scope.
    if(result.followup&&scopeOf(id,result.followup)===load(id).scope)save(id,data=>{data.scope=scopeOf(id)})
    return true
  }

  async function publish(id,{task,tests},folder){
    const {repo}=load(id)
    let result
    try{
      const allowed=()=>{
        // The owner may stop, switch uploads off or change the repository while an upload runs.
        const current=load(id),{tasks,brief}=project(id),items=host.items(id)
        check(running(current,id)&&scopeOf(id)===current.scope&&current.repo===repo&&current.github!=='off'&&
          (current.approved?.[folder]===terms(tests)||current.github==='auto'&&!held(tasks.find(t=>t.id===task),brief,items.find(e=>e.id===task),tasks,items)),409)
      }
      result=await host.publish(id,task,folder,repo,allowed,
        ()=>save(id,data=>{data.scope=scopeOf(id)}),tests)
    }catch(error){
      if(locked(error))throw error
      result={refused:'github'}
    }
    const {refused,sha,slug,unlinked}=result
    if(['stopped','sent','lost'].includes(refused)){
      // Nothing here is known to be on the branch. The same upload adds nothing twice, so a later continue may try this step again.
      save(id,data=>{for(const key of Object.keys(data.tries))if(key.startsWith('publish|'+task+'|'+folder+'|'))delete data.tries[key]})
      note(id,{kind:'refused',task,reason:refused})
      return
    }
    // Without the link the build cannot be read. The same upload runs again and only adds the link.
    if(unlinked)return note(id,{kind:'published',task,detail:slug})
    save(id,data=>{
      (data[refused?'refused':'published']??={})[folder]=refused??sha
      // Every upload starts a new build with its own polls.
      if(!refused)forgetPolls(data,folder)
    })
    note(id,refused?{kind:'refused',task,reason:refused}:{kind:'published',task,detail:slug,...(tests?{tests:tests.length}:{})})
  }

  // What one step needs from the worker. The providers are the ones that the owner allowed and that answer now.
  function request(record,work,plan,move,cap){
    if(move.action==='last')return {task:move.task,opus:record.opus===true,known:record.known??{},left:record.last?.left??[]}
    const google=record.antigravity?agyProvider():''
    const antigravity=!!google&&!host.isPaused(google)
    // The owner's own model writes ordinary documents and tests. Other providers still review them.
    const target=work.tasks.find(t=>t.id===move.task),items=host.items(work.id)
    const helper=target&&!coder(target)&&!held(target,work.brief,items.find(e=>e.id===target.id),work.tasks,items)&&record.local&&localProviders().includes(record.local)&&!host.isPaused(record.local)?record.local:''
    return ['revise','review'].includes(move.action)?
      {model:'review',rework:move.action==='revise',claudeLimit:cap,focus:move.task,mandate:{workshop:record.workshop===true,open:plan.usable,...(move.disputed?{disputed:move.task}:{}),...(record.spoiled?.[move.key]?{repeat:true}:{}),google:antigravity?google:'',opus:record.opus===true}}:
      {model:'smart',limit:1,callLimit:cap,claudeLimit:cap,reuse:move.action==='draft',drafts:false,shared:false,
        antigravity:antigravity||!!helper,opus:record.opus,...(move.action==='retry'?{recover:move.task}:{}),mandate:{only:move.task,open:plan.usable,helper,google:antigravity?google:'',opus:record.opus===true,workshop:record.workshop===true}}
  }

  // An answer waits only for a request of its own project. Using it sends nothing, so a paused team takes it too.
  function take(id){
    const answers=load(id)?.answers??[]
    if(!answers.length||host.using(id))return !answers.length
    for(const kept of answers){
      const {action,task,note:text}=kept,current=action==='revise'&&host.record(id).items.find(e=>e.id===task)?.folder
      // A change that the owner asked for also holds for the version that was made meanwhile. Every other answer is about one exact version.
      try{apply(id,current?{...kept,folder:current}:kept)}
      catch(error){
        if(locked(error))return false
        save(id,data=>{data.answers=data.answers.filter(a=>a.task!==task)})
        note(id,{kind:'dropped',task,...(text?{detail:text}:{})})
      }
    }
    return true
  }

  async function advance(id){
    if(closed)return
    let taken
    // Only a held lock is worth another try. Any other fault meets the checks below.
    try{taken=take(id)}catch(error){taken=!locked(error)}
    if(!taken||live.has(id)&&host.occupied()){later(id,1000);return}
    if(!live.has(id))return
    const counted=[]
    const count=key=>{save(id,data=>{(data.tries??={})[key]=(data.tries[key]??0)+1});counted.push(key)}
    try{
      const record=load(id)
      if(record.state!=='active')return
      if(record.expires<=now())return pause(id,'expired')
      if(scopeOf(id)!==record.scope)return pause(id,'scope')
      const report=host.status(id)
      const plan=measure(id,report,record)
      for(const ask of plan.asks){
        const mark=ask.kind+'|'+ask.folder
        if(record.asked?.[ask.task]===mark)continue
        save(id,data=>{(data.asked??={})[ask.task]=mark})
        note(id,{kind:'ask',task:ask.task,reason:ask.kind})
      }
      if(plan.done){
        live.delete(id)
        save(id,data=>{data.state='finished';data.reason=''})
        note(id,{kind:'finish'})
        return
      }
      const move=plan.moves[0]
      if(!move)return
      if(move.action==='build'){
        const known=await build(id,move,report)
        later(id,known?0:interval)
        return
      }
      if(move.action==='publish'){
        count(move.key)
        await publish(id,move,report.items.find(e=>e.id===move.task).folder)
        later(id)
        return
      }
      if(move.action==='return'){
        count(move.key)
        const from=report.items.find(e=>e.id===move.task)
        for(const {task,count:found,finding} of move.fixes){
          // A held report also holds the code that changes because of it.
          if(from.guarded)guard(id,task)
          object(id,task,report.items.find(e=>e.id===task).folder,{role:'tester',provider:from.provider,finding})
          note(id,{kind:'return',task,from:[move.task],detail:String(found)})
        }
        later(id)
        return
      }
      if(move.action==='mend'){
        count(move.key)
        for(const {task,finding,...others} of mend(id,false))note(id,{kind:'mend',task,from:others.with,detail:finding})
        later(id)
        return
      }
      // An owner who accepts the work at an empty limit, instead of adding requests, does not pay for this one either.
      if(move.action==='skip'||move.action==='last'&&(move.over||record.free)&&record.used>=record.limit){
        save(id,data=>{data.last={...data.last,mark:move.mark,findings:[],unread:true,at:now()}})
        note(id,{kind:'skip',reason:move.action==='skip'?'failed':'requests'})
        later(id)
        return
      }
      if(move.action==='accept'){
        const item=report.items.find(e=>e.id===move.task)
        count(move.key)
        const {tasks,brief}=project(id)
        host.accept(id,move.task,item.folder,'Orchestrator',t=>
          check(!held(t,brief,item,tasks,report.items)&&!(record.workshop&&item.workshop&&taste(t)),409))
        note(id,{kind:'accept',task:move.task,by:item.votes.map(v=>({role:v.role,provider:v.provider})),...(item.ci?{detail:'build'}:{})})
        later(id)
        return
      }
      let left=record.limit-record.used
      if(left<=0)return pause(id,'requests')
      const work=project(id),lines=[]
      const width=json('office/company.json').maxConcurrentTasks
      let starting=board().tasks.filter(t=>t.status==='doing').length
      // The first step always goes. Others join it when neither one reads the work of the other.
      for(const next of [move,...plan.moves.filter(m=>m!==move&&paid.includes(m.action))]){
        if(lines.length>=width||left<=0)break
        const first=next===move,starts=['draft','retry'].includes(next.action)
        if(!first&&(starts&&starting>=width||!lines.every(line=>apart(line.task,next.task,work.tasks))))continue
        const {queue,blocked}=(next.action==='last'?host.last:host.plan)(id,request(record,work,plan,next,Math.min(16,left)))
        if(!queue.length){
          // A step that cannot join now gets its own turn later.
          if(!first)continue
          const reason=blocked.find(b=>b.id===next.task)?.reason??'changed',away=['cooldown','provider'].includes(reason)
          if(next.action!=='last'||!away)count(next.key)
          if(away)return pause(id,'provider')
          save(id,data=>{data.tries[next.key]=2})
          note(id,{kind:'blocked',task:next.task,reason})
          later(id)
          return
        }
        // A look at the whole project counts when it fails, so a stop or a restart is no failure.
        if(next.action!=='last')count(next.key)
        if(starts)starting++
        left-=queue.length
        lines.push({task:next.task,move:next,queue})
      }
      for(const {move,queue} of lines){
        const first=queue[0],judges=queue.filter(q=>q.review&&!q.fix)
        note(id,{kind:move.action,...(move.action==='last'?{}:{task:move.task}),owner:first.owner,provider:first.provider,
          ...(first.policy||first.why?{reason:first.why??first.policy.why??first.policy.rule}:{}),...(move.from?{from:move.from}:{}),
          ...(first.approach?{detail:'approach'}:{}),
          ...(judges.length?{by:judges.map(q=>({role:q.owner,provider:q.provider}))}:{})})
      }
      host.launch(id,lines.flatMap(line=>line.queue),{mandate:true,...(move.action==='last'?{look:move.key}:{}),began:now(),lines:lines.map(line=>line.queue),steps:Object.fromEntries(lines.map(line=>[line.task,line.move.key])),left:()=>{const {limit,used}=load(id);return limit-used},report(findings){
        const {provider}=lines[0].queue[0]
        save(id,data=>{data.last={id:randomUUID(),mark:move.mark,sent:!!data.last?.sent,findings,provider,at:now(),...(data.last?.left?{left:data.last.left}:{})}})
        note(id,{kind:'whole',detail:String(findings.length)})
      },spend(){
        // Every request checks the approval again. One run can hold several requests.
        save(id,data=>{
          if(!live.has(id)||data.state!=='active'||data.expires<=now()||data.used>=data.limit||scopeOf(id)!==data.scope)throw Error('stopped')
          data.used++
        })
      }})
    }catch(error){
      // Another writer may hold the board for a moment. Anything else stops for the owner.
      if(locked(error)){
        try{if(counted.length)save(id,data=>{for(const key of counted)data.tries[key]--})}catch{/* Counted once too often. The owner can ask for another try. */}
        return later(id,1000)
      }
      try{pause(id,'changed')}catch{live.delete(id)}
    }
  }

  function settled(job){
    const {id,state}=job
    // How long the team worked on this project, without the time that it waited for somebody. A stopped run counts too.
    if(job.mandate)try{save(id,data=>{if('worked' in data)data.worked+=now()-job.began})}catch{/* Only this number is lost. */}
    try{if(job.mandate&&live.has(id)){
      if(state.state==='stopped')pause(id,'owner')
      else if(state.error!=='stopped'){
        const failed=state.state==='failed'
        for(const issue of failed?[{id:state.current,reason:state.error},...job.lines?.length>1?state.issues:[]]:state.issues)
          note(id,{kind:'failed',...(issue.id?{task:issue.id}:{}),reason:issue.reason})
        // The second provider does not get a step again that it spoiled.
        const spoiled=(job.missed??[]).filter(m=>m.provider.startsWith('agy:')&&spoils.includes(m.reason)&&job.steps?.[m.id])
        save(id,data=>{
          data.streak=failed||state.issues.length?(data.streak??0)+1:0
          if(job.look&&data.streak)data.tries[job.look]=(data.tries[job.look]??0)+1
          for(const {id:task,provider} of spoiled)(data.spoiled??={})[job.steps[task]]=provider
        })
        if(load(id).streak>=3)pause(id,'failures')
      }
    }}finally{for(const other of new Set([...live,id]))later(other)}
  }

  function act(id,body){
    check(id!=='company',409)
    const {action}=body??{}
    const keys={start:['requests','antigravity','opus','scope','consent'],stop:[],resume:['scope'],extend:['requests'],
      accept:['task','folder'],restore:['task','folder','version'],publish:['task','folder','checks'],github:['github','repo'],fix:['task','folder'],retest:['task','folder'],investigate:['task','folder'],drop:['task','folder'],known:['task','folder'],mend:['task','folder','set'],leave:['task','folder','set'],revise:['task','folder','note'],retry:['task']}[action]
    const extra=(action==='start'?['local','github','repo','workshop']:action==='revise'?['hold']:[]).filter(k=>Object.hasOwn(body,k))
    check(keys&&Object.keys(body).sort().join()===['action',...keys,...extra].sort().join())
    const amount=n=>Number.isInteger(n)&&n>=1&&n<=bounds.requests
    const record=load(id)
    if(action==='start'){
      check(typeof body.antigravity==='boolean'&&typeof body.opus==='boolean'&&amount(body.requests))
      const local=body.local??'',workshop=body.workshop??false
      check(typeof workshop==='boolean')
      check(local===''||localProviders().includes(local))
      const terms=uploads(body)
      check(body.consent===true,403)
      check(body.scope===scopeOf(id),412)
      check(!running(record,id)&&!host.busy(id),409)
      check(project(id).tasks.some(t=>t.status!=='done'),409)
      for(const kept of record?.answers??[])if(kept.hold)guard(id,kept.task)
      save(id,data=>{
        // Requests and time of the whole project. An older record does not know its time, so none is claimed.
        const log=data.log??[],spent=(data.spent??0)+(data.used??0),worked=data.version?data.worked:0
        for(const key of Object.keys(data))delete data[key]
        Object.assign(data,{version:1,state:'active',reason:'',limit:body.requests,used:0,spent,worked,antigravity:body.antigravity,local,opus:body.opus,workshop,...terms,
          created:now(),expires:now()+bounds.days*86400000,scope:body.scope,tries:{},polls:{},asked:{},known:{},published:{},refused:{},approved:{},answers:[],streak:0,
          log:[...log,{at:now(),kind:'start',detail:String(body.requests)}]})
      })
      live.add(id)
      later(id)
      return
    }
    check(record,409)
    if(action==='github'){
      check(record.expires>now(),409)
      const terms=uploads(body)
      save(id,data=>{Object.assign(data,terms,{refused:{}});data.log.push({at:now(),kind:'github',detail:terms.github})})
      if(running(record,id))later(id)
      return
    }
    if(action==='stop'){
      check(running(record,id),409)
      pause(id,'owner')
      host.cancel(id)
      return
    }
    if(action==='extend'){
      check(amount(body.requests))
      check(record.state!=='finished',409)
      save(id,data=>{
        data.limit+=body.requests
        delete data.free
        // There is room again for the review that was left out.
        if(data.last?.unread)Object.assign(data.last,{mark:'',unread:false})
        data.log.push({at:now(),kind:'extend',detail:String(body.requests)})
      })
      if(record.reason==='requests'&&record.expires>now()&&record.scope===scopeOf(id))go(id)
      // A team that waits for the owner may have work again.
      else if(running(record,id))later(id)
      return
    }
    if(action==='resume'){
      check(!running(record,id)&&!host.busy(id)&&record.state!=='finished'&&record.expires>now()&&record.used<record.limit,409)
      check(body.scope===scopeOf(id),412)
      save(id,data=>{data.scope=body.scope})
      go(id)
      return
    }
    check(typeof body.task==='string'&&/^T\d+$/.test(body.task))
    if(action!=='retry')check(typeof body.folder==='string'&&body.folder.length<300)
    if(action==='revise')check(typeof body.note==='string'&&body.note.trim()&&body.note.length<=500&&safe(body.note))
    check(body.hold===undefined||typeof body.hold==='boolean')
    if(action==='restore')check(typeof body.version==='string'&&body.version.length<300&&body.version!==body.folder)
    if(action==='publish')check(typeof body.checks==='string'&&/^([a-f0-9]{32})?$/.test(body.checks))
    if(['mend','leave'].includes(action))check(typeof body.set==='string'&&body.set.length<40)
    const finished=record.state==='finished'
    check(!finished||action==='revise'&&record.expires>now(),409)
    // A change that still waits for the same task is kept, together with the new one.
    const kept=record.answers?.find(a=>a.task===body.task),waiting=action==='revise'&&kept?.action==='revise'&&kept
    const text=[waiting?.note,body.note?.trim()].filter(Boolean).join('\n')
    check(text.length<=bounds.wish)
    const answer={action,task:body.task,folder:body.folder??'',note:text,...(action==='publish'?{checks:body.checks}:{}),...(action==='restore'?{version:body.version}:{}),...(body.set?{set:body.set}:{}),...(body.hold||kept?.hold?{hold:true}:{})}
    if(host.using(id))save(id,data=>{data.answers=[...(data.answers??[]).filter(a=>a.task!==answer.task),answer]})
    else{
      apply(id,answer)
      // The requests are used up, but what follows an acceptance may be free. A step that costs one stops the team again.
      if(record.state==='paused'&&record.reason==='requests'&&['known','accept','leave','drop'].includes(action)&&record.expires>now()&&record.scope===scopeOf(id)){
        save(id,data=>{data.free=true})
        return go(id)
      }
    }
    if(finished)go(id)
    else later(id)
  }
  // The upload terms are part of the owner's approval.
  function uploads({github='off',repo=''}){
    check(modes.includes(github)&&typeof repo==='string')
    check(github==='off'||githubSettings().mode!=='off'&&/^[a-zA-Z0-9][\w.-]{0,99}$/.test(repo))
    return {github,repo:github==='off'?'':repo}
  }
  function go(id){
    save(id,data=>{data.state='active';data.reason='';data.streak=0;data.log.push({at:now(),kind:'resume'})})
    live.add(id)
    later(id)
  }

  const changing=(id,task)=>!!load(id)?.answers?.some(a=>a.task===task&&a.action==='revise')
  return {view,act,settled,strict,short,fits,changing,kick(id){if(live.has(id))later(id)},
    close(){closed=true;for(const timer of timers.values())clearTimeout(timer);live.clear()}}
}
