import {existsSync,readdirSync} from 'node:fs'
import {json,path} from '../../../scripts/common.mjs'
import {classify,without} from './routing.mjs'
import {guarded,plain} from './mandate.mjs'

// Who makes each task under a mandate. The planner may choose with a reason. These are the defaults and the limits it cannot cross.
export const makers=['opus','sonnet','google']
const coders=['frontend-developer','backend-developer','mobile-developer']
const deciding=['ui-ux-designer','software-architect','security-engineer','cto']
const writing=['technical-writer','qa-engineer']
export const vendor=provider=>String(provider??'').startsWith('agy:')?'google':provider

// Direction and hard decisions go to the strongest model, building to the standard one, documents and test steps to Google.
export function usual(task){
  if(deciding.includes(task.owner))return 'opus'
  if(coders.includes(task.owner))return 'sonnet'
  if(writing.includes(task.owner))return 'google'
  return classify(task)==='critical'?'opus':'sonnet'
}
// Words that mark people's data, secrets or money anywhere in the idea or in the work that a task reads.
const hidden=/\b(security|oauth|rbac|encryption|(?:api|access) (?:keys?|tokens?)|confidential|private|internal[- ]only|personally identifiable|pii|customer data|secrets?|credentials?|passwords?|payments?)\b|(?:^|[^\p{L}])(?:ال)?(?:سري(?:ة|ه)?|خاص(?:ة|ه)?|داخلي فقط|بيانات العملاء|الدفع|أمن المعلومات|مصادقة|تشفير|كلم(?:ة|ات) (?:ال)?(?:سر|مرور))(?!\p{L})/iu
// A plan's list of things that are not built yet says nothing about the work itself.
const later=/^(Not in this version|برا النسخة دي): /u
// Allowed extras may be built, and the owner can edit them, so each one is read by itself.
const extras=/^(Not required, the maker adds the small ones that help the user|مش مطلوب، والمنفذ يضيف منه الصغير اللي هيفرق في الاستخدام): /u
const parts=text=>extras.test(text)?text.replace(extras,'').split(/[,،]\s*/u):[text]
// `also` holds the other text that goes with the request: agreed decisions, memory and earlier messages.
export function closed({task,parents=[],brief='',material=false,also=[]}){
  if(material||['critical','sensitive'].includes(classify(task))||parents.some(p=>p.owner==='security-engineer'))return true
  return [brief,...also.filter(text=>typeof text==='string'&&!later.test(text)).flatMap(parts),...[task,...parents].map(t=>t.title+' · '+(t.acceptance??''))]
    .map(text=>without(text,task.topics)).some(text=>guarded.test(plain(text))||hidden.test(text))
}
// Finished files say "login" or "role" in ordinary code, so only a plain mark of private content counts there.
export const marked=text=>/\b(confidential|internal[- ]only|personally identifiable|pii|customer data)\b|(?:^|[^\p{L}])(?:و|ب|ل)?(?:ال|لل)?(?:سري(?:ة|ه)?|بيانات العملاء|داخلي فقط)(?!\p{L})/iu.test(text.normalize('NFKC'))

// Google writes text only. It never builds, decides, or sees protected or private work.
export const suits=(maker,task,shut)=>maker!=='google'||!shut&&!coders.includes(task.owner)&&!deciding.includes(task.owner)
export const planned=(maker,task,shut)=>[makers.includes(maker)?maker:usual(task),'sonnet'].find(m=>suits(m,task,shut))

const routes={opus:'claude-opus',sonnet:'claude-standard',google:'google-fast'}
export const routeOf=maker=>routes[maker]
// The owner may change the route on the plan screen, so the saved choice is read from there.
export const makerOf=({route,modelId})=>route?.startsWith('google-')?'google':modelId==='opus'?'opus':route?.startsWith('claude-')?'sonnet':undefined

// strong and google say whether the owner allowed that provider and it answers now. `shut` marks private or protected work, and `long` means that its inputs do not fit in one message.
export function choose({task,strong,google='',helper='',shut=false,long=false,failed=0,back=false,records={}}){
  const pick=(provider,why)=>({provider,why})
  if(failed>1&&strong)return pick('opus','failed')
  // The owner picked an own model for ordinary documents and tests.
  if(helper&&!shut&&!back&&task.maker!=='opus'&&['planning','routine'].includes(classify(task)))return pick(helper,'local')
  const why=makers.includes(task.maker)?'plan':'role',want=why==='plan'?task.maker:usual(task)
  if(want==='opus')return strong?pick('opus',why):pick('sonnet','limit')
  if(want==='sonnet')return pick('sonnet',why)
  if(!suits('google',task,shut))return pick('sonnet','private')
  if(back)return pick('sonnet','failed')
  if(long&&google)return pick('sonnet','long')
  if(!google)return pick('sonnet','away')
  return weak(records.google)?pick('sonnet','record'):pick(google,why)
}

// The maker keeps its own corrections. After a rejected correction the strongest model takes over.
export function corrector({author,strong,google='',shut=false,again=false}){
  if(again&&strong)return 'opus'
  if(author==='opus')return strong?'opus':'sonnet'
  return vendor(author)==='google'&&author===google&&!shut&&!again?google:'sonnet'
}

// A reviewer is never the model that made the work, when another one is allowed.
export function judge({author,strong,google='',shut=false,records={}}){
  const other=author==='sonnet'&&strong?'opus':'sonnet'
  if(!google||shut||vendor(author)==='google')return {provider:other}
  return blind(records.google)?{provider:other,why:'record'}:{provider:google}
}

// The one report of small work comes from another model than the page: from Claude when it has one, else from Google.
// Nobody checks this report again, so a provider whose earlier work or reviews were poor does not write it.
export function apartFrom({author,strong,google='',shut=false,records={}}){
  const own=judge({author,strong}).provider
  return own!==author||weak(records.google)?own:judge({author,strong,google,shut,records}).provider
}

const recent=30*86400000
const blank=()=>({tasks:0,first:0,returned:0,defects:0,minutes:[],reviews:0,caught:0,missed:0})
const weak=row=>!!row&&row.tasks>=4&&row.first*2<row.tasks
const blind=row=>!!row&&row.reviews>=5&&!row.caught&&row.missed>=2

// Results of real work, read from the logs of every mandate on this computer. Only numbers leave this function.
export function measure(logs,now=Date.now()){
  const totals={}
  const of=id=>totals[id]??=blank()
  const asked=(row,by=[])=>{for(const v of by){const id=vendor(v.provider);of(id).reviews++;row.judges.push({role:v.role,id})}}
  for(const log of logs){
    const open=new Map()
    for(const e of log){
      if(!e?.task||!(e.at>now-recent))continue
      const row=open.get(e.task),who=vendor(e.provider)
      if(['draft','retry'].includes(e.kind)&&who&&who!=='saved')open.set(e.task,{maker:who,makers:new Set([who]),since:e.at,clean:true,judges:[]})
      if(!row)continue
      if(e.kind==='failed')row.since=0
      if(e.kind==='review'){
        if(row.since){of(row.maker).minutes.push((e.at-row.since)/60000);row.since=0}
        asked(row,e.by)
      }
      if(e.kind==='return')of(row.maker).defects+=Number(e.detail)||0
      if(e.kind==='revise'){
        const from=e.from??[]
        if(!from.includes('inputs')){
          row.clean=false
          of(row.maker).returned++
          // A fault that testing or the build found later was in front of these reviewers.
          const late=from.some(x=>['tester','ci'].includes(x))
          for(const {role,id} of row.judges){
            if(from.includes(role))of(id).caught++
            else if(late)of(id).missed++
          }
        }
        row.judges=[]
        row.since=e.at
        if(who){row.maker=who;row.makers.add(who)}
        // The same run usually asks for the review of the correction.
        asked(row,e.by)
      }
      if(e.kind==='accept'||e.kind==='answer'&&e.action==='accept'){
        for(const id of row.makers){of(id).tasks++;if(row.clean)of(id).first++}
        open.delete(e.task)
      }
    }
  }
  const middle=list=>list.length?Math.round(list.sort((a,b)=>a-b)[Math.floor(list.length/2)]*10)/10:null
  return Object.fromEntries(Object.entries(totals).map(([id,row])=>[id,{...row,minutes:middle(row.minutes)}]))
}

const folder='office/memory/private'
export function records(){
  if(!existsSync(path(folder)))return {}
  return measure(readdirSync(path(folder)).filter(name=>/^mandate-[a-z][a-z0-9-]*\.json$/.test(name)).flatMap(name=>{
    // One damaged file must not stop the work, whether it cannot be read or cannot be counted.
    try{const {log}=json(folder+'/'+name);measure([log]);return [log]}catch{return []}
  }))
}
