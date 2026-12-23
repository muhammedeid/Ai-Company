import {existsSync} from 'node:fs'
import {change,json,path,LockedError,acceptedAs} from '../../../scripts/common.mjs'
import {board,validate,reviseTasks} from '../../../scripts/workflow.mjs'
import {risky,reviewState,projectScope,ancestors,developer,tested} from './reviews.mjs'
import {agyProvider} from './antigravity.mjs'

// One owner approval lets the orchestrator work on one project within fixed limits.
// It never publishes, deploys, merges or adds a provider the owner did not pick.
export const bounds={requests:30,days:7,polls:40,log:200}
const file=id=>'office/memory/private/mandate-'+id+'.json'
const hooks={before(){},after(){}}
const order=['return','accept','revise','review','retry','draft','build']
const recoverable=['provider','format','file-count','summary','readonly','content','duplicate','invalid-output']
const locked=error=>error instanceof LockedError||/^Another writer holds/.test(error?.message??'')
// A developer's delivery is code even when it arrives as Markdown.
const documents=(task,item)=>!['frontend-developer','backend-developer','mobile-developer'].includes(task.owner)&&
  item.files.length>0&&item.files.every(name=>/\.md$/i.test(name)||name==='docs/openapi.yaml')
// Writing down an agreed interface is ordinary work. Choosing a technology is not.
const agreed=title=>/\b(contract|openapi)\b|(?:^|\s)عقد(?=\s|$)/i.test(title)&&
  !/\b(choose|choice|select\w*|pick|compare|comparison|evaluate|stack|framework|technology|vendor)\b|اختيار|اختار|اختر|مقارنة|تقني|إطار/i.test(title)

// Decisions that stay with the owner whatever the reviewers say.
export function reserved(task,brief){
  if(['security-engineer','database-engineer','devops-engineer'].includes(task.owner))
    return {'security-engineer':'access','database-engineer':'database','devops-engineer':'operations'}[task.owner]
  if(['software-architect','cto'].includes(task.owner)&&!agreed(task.title))return 'technology'
  return risky(task,brief)?'sensitive':''
}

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

// Pure decision step. `items` are status rows, so stale votes and changed files are already excluded.
export function assess({tasks,brief,items,recovery=[],tries={},polls={},known={},retries}){
  const byId=new Map(items.map(item=>[item.id,item]))
  const failures=new Map(recovery.map(row=>[row.id,row]))
  const usable=new Set(),moves=[],asks=[],ready=[]
  const done=new Set(tasks.filter(t=>t.status==='done').map(t=>t.id))
  for(const t of tasks){
    if(done.has(t.id)){usable.add(t.id);continue}
    const item=byId.get(t.id),failure=failures.get(t.id)
    const ask=(kind,detail,extra)=>asks.push({task:t.id,owner:t.owner,kind,folder:item?.folder??'',...(detail?{detail}:{}),...extra})
    const move=(action,extra={})=>{
      const key=[action,t.id,item?.folder??'',item?.votes.length??0,failure?.attempts??0].join('|')
      // The same step twice without progress is not a plan. Bring it to the owner.
      if((tries[key]??0)>=2)ask('stuck','repeat')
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
    if(item.ci==='failed'&&!item.stale){
      if(t.ci?.action==='rework'&&(item.ciAttempts??0)<retries&&(item.revisions??0)<retries)move('revise',{from:['ci']})
      else ask(t.ci?.action==='rework'?'stuck':'build',item.ciCode)
      continue
    }
    if(item.stale||rejected.length){
      // New inputs come from upstream work that has its own limit, so they do not use up this one.
      if(item.stale||(item.revisions??0)<retries)move('revise',{from:item.stale?['inputs']:rejected.map(v=>v.role)})
      else ask('stuck','revisions')
      continue
    }
    const missing=item.required.filter(role=>!item.votes.some(v=>v.role===role))
    if(missing.length){move('review',{roles:missing});continue}
    if(item.sql&&item.sql.status!=='passed'){ask('sql');continue}
    if(item.ci&&item.ci!=='passed'){
      if((polls[item.folder]??0)<bounds.polls&&item.ciCheck)moves.push({action:'build',task:t.id,key:''})
      else ask('build')
      continue
    }
    const sources=tested(t,tasks)
    const kind=reserved(t,brief)||(!t.acceptance?.trim()?'criteria':!item.votes.length?'evidence':
      sources.length&&!item.defects?'unlisted':documents(t,item)||item.ci==='passed'?'':'code')
    const open=sources.length&&!known[item.folder]?item.defects??[]:[]
    if(open.length){
      const fixes=assign(open,sources)
      const current=x=>{
        const task=tasks.find(t=>t.id===x.task),source=byId.get(x.task)
        return task.status==='waiting'&&source&&task.reason==='Review '+source.folder&&(source.revisions??0)<retries
      }
      if(fixes&&fixes.every(current))move('return',{fixes})
      else ask('defects',undefined,{defects:open.map(d=>d.text),fixable:!!fixes&&fixes.every(x=>byId.has(x.task))})
      continue
    }
    // Reviewed work that only lacks a build can feed the next task. Owner choices cannot.
    if(!kind||kind==='code')usable.add(t.id)
    ready.push({t,kind,ask,move})
  }
  // Finished code waits for the tests that cover it, unless those tests are stopped themselves.
  const before=new Map(tasks.map(t=>[t.id,ancestors(t,tasks)]))
  const waits=({t,kind})=>developer(t)&&['','code'].includes(kind)
  const settle=({t,kind,ask,move})=>{
    if(kind)ask(kind)
    else if(t.after.every(id=>done.has(id)))move('accept')
  }
  ready.filter(row=>!waits(row)).forEach(settle)
  const stopped=new Set(asks.filter(a=>a.kind!=='defects').map(a=>a.task))
  for(const row of ready.filter(waits)){
    const tests=tasks.filter(x=>before.get(x.id).has(row.t.id)&&!usable.has(x.id)&&tested(x,tasks).length)
    if(!tests.some(x=>![x.id,...before.get(x.id)].some(id=>stopped.has(id))))settle(row)
  }
  const place=id=>tasks.findIndex(t=>t.id===id)
  asks.sort((a,b)=>place(a.task)-place(b.task))
  moves.sort((a,b)=>order.indexOf(a.action)-order.indexOf(b.action))
  return {moves,asks,usable:[...usable].filter(id=>!done.has(id)),done:tasks.length>0&&done.size===tasks.length}
}

export function registerMandates({check,tag,safe,host,now=Date.now,interval=30000}){
  const live=new Set(),timers=new Map()
  let closed=false
  const load=id=>existsSync(path(file(id)))?json(file(id)):null
  const save=(id,update)=>change(file(id),data=>{update(data);data.log=(data.log??[]).slice(-bounds.log)},{})
  const note=(id,entry)=>save(id,data=>{(data.log??=[]).push({at:now(),...entry})})
  const project=id=>{
    const data=validate(board())
    return {data,brief:data.projects.find(p=>p.id===id)?.brief??'',tasks:data.tasks.filter(t=>t.project===id)}
  }
  // The approved work: a different brief, repository or task list needs a new approval.
  function scopeOf(id,added){
    const {data,tasks}=project(id)
    const {brief,repo,archived}=data.projects.find(p=>p.id===id)??{}
    return tag([id,brief,repo??'',archived===true,tasks.filter(t=>t.id!==added).map(t=>[t.id,t.title,t.owner,t.after,t.acceptance??''])])
  }
  const running=(record,id)=>record?.state==='active'&&live.has(id)&&record.expires>now()
  const strict=id=>live.has(id)&&running(load(id),id)
  const measure=(id,report,record)=>{
    const {tasks,brief}=project(id)
    return assess({tasks,brief,items:report.items,recovery:report.recovery,tries:record.tries,polls:record.polls,known:record.known,retries:report.retryLimit})
  }

  function view(id,report){
    const record=load(id)
    const offer={scope:scopeOf(id),requests:bounds.requests,days:bounds.days}
    if(!record)return {state:'none',offer}
    const {state,reason,limit,used,antigravity,opus,created,expires,log}=record
    const open=running(record,id)
    const plan=measure(id,report,record)
    return {offer,limit,used,antigravity,opus,created,expires,log:log.slice(-60),
      state:state!=='active'?state:open?'active':'paused',
      // A restart never continues by itself. The owner presses continue.
      reason:state==='active'&&!open?(record.expires>now()?'restart':'expired'):reason,
      phase:!open?'':host.busy(id)?'working':plan.moves.some(m=>m.action!=='build')?'working':plan.moves.length?'building':plan.asks.length?'owner':'working',
      // A request in progress is not a question yet.
      asks:plan.asks.filter(a=>!record.answers?.some(x=>x.task===a.task)&&!(host.busy(id)&&a.task===report.current)),answers:(record.answers??[]).map(a=>({task:a.task,action:a.action}))}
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

  // Records why a delivery must change. The usual revision step then picks it up.
  function object(id,task,folder,vote,fresh){
    const record=host.record(id)
    const entry=record.items.find(e=>e.id===task)
    const data=board(),current=data.tasks.find(x=>x.id===task)
    check(entry&&entry.folder===folder&&current.status==='waiting'&&current.reason==='Review '+folder,409)
    const {signature,votes}=reviewState(current,entry,tag,projectScope(data,id))
    entry.signature=signature
    entry.votes=[...votes.filter(v=>v.role!==vote.role),{...vote,verdict:'changes'}]
    if(fresh)entry.revisions=0
    host.persist(id,record)
  }

  function apply(id,{action,task,folder,note:text}){
    const t=board().tasks.find(t=>t.id===task&&t.project===id)
    check(t,409)
    const touched=[task]
    if(action==='accept')host.accept(id,task,folder,'Owner')
    else if(action==='retry'){
      const record=host.record(id)
      check(t.status!=='done',409)
      if(record.recovery?.some(f=>f.id===task)){
        record.recovery=record.recovery.filter(f=>f.id!==task)
        host.persist(id,record)
      }
    }else if(['fix','known'].includes(action)){
      const record=host.record(id),report=record.items.find(e=>e.id===task)
      check(report?.folder===folder&&t.status==='waiting'&&t.reason==='Review '+folder&&report.defects?.length,409)
      if(action==='known')save(id,data=>{(data.known??={})[folder]=true})
      else{
        const fixes=assign(report.defects,tested(t,project(id).tasks))
        check(fixes?.every(x=>record.items.some(e=>e.id===x.task)),409)
        report.revisions=0
        host.persist(id,record)
        for(const {task:source,finding} of fixes){
          const own=record.items.find(e=>e.id===source)
          if(board().tasks.find(x=>x.id===source).status==='done')reopen(id,source,own.folder)
          object(id,source,own.folder,{role:'tester',provider:report.provider,finding},true)
          touched.push(source)
        }
      }
    }else{
      if(t.status==='done')reopen(id,task,folder)
      // An explicit owner instruction starts a fresh, still bounded set of revisions.
      object(id,task,folder,{role:'owner',provider:'owner',finding:text},true)
    }
    save(id,data=>{
      data.answers=(data.answers??[]).filter(a=>a.task!==task)
      data.tries=Object.fromEntries(Object.entries(data.tries??{}).filter(([key])=>!touched.includes(key.split('|')[1])))
      for(const x of touched)if(data.asked)delete data.asked[x]
      data.log.push({at:now(),kind:'answer',task,action,...(text?{detail:text}:{})})
    })
  }

  async function build(id,move,report){
    const {folder}=report.items.find(e=>e.id===move.task)
    const first=!load(id).polls?.[folder]
    save(id,data=>{(data.polls??={})[folder]=(data.polls[folder]??0)+1})
    if(first)note(id,{kind:'build',task:move.task})
    let result
    try{result=await host.checkBuild(id,move.task,folder)}catch{/* Not finished or unavailable. Poll again within the limit. */}
    if(!result)return false
    note(id,{kind:'built',task:move.task,reason:result.status,detail:result.failure?.code})
    // Only the investigation opened by this result may extend the approved scope.
    if(result.followup&&scopeOf(id,result.followup)===load(id).scope)save(id,data=>{data.scope=scopeOf(id)})
    return true
  }

  async function advance(id){
    if(closed||!live.has(id))return
    if(host.occupied()){later(id,1000);return}
    let counted=''
    const count=key=>{save(id,data=>{(data.tries??={})[key]=(data.tries[key]??0)+1});counted=key}
    try{
      let record=load(id)
      if(record.state!=='active')return
      if(record.expires<=now())return pause(id,'expired')
      if(scopeOf(id)!==record.scope)return pause(id,'scope')
      for(const answer of record.answers??[]){
        try{apply(id,answer)}
        catch(error){
          if(locked(error))throw error
          save(id,data=>{data.answers=data.answers.filter(a=>a.task!==answer.task)});note(id,{kind:'dropped',task:answer.task})
        }
      }
      record=load(id)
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
      if(move.action==='return'){
        count(move.key)
        const from=report.items.find(e=>e.id===move.task)
        for(const {task,count:found,finding} of move.fixes){
          object(id,task,report.items.find(e=>e.id===task).folder,{role:'tester',provider:from.provider,finding})
          note(id,{kind:'return',task,from:[move.task],detail:String(found)})
        }
        later(id)
        return
      }
      if(move.action==='accept'){
        const item=report.items.find(e=>e.id===move.task)
        count(move.key)
        host.accept(id,move.task,item.folder,'Orchestrator',t=>
          check(!reserved(t,project(id).brief),409))
        note(id,{kind:'accept',task:move.task,by:item.votes.map(v=>({role:v.role,provider:v.provider})),...(item.ci?{detail:'build'}:{})})
        later(id)
        return
      }
      const left=record.limit-record.used
      if(left<=0)return pause(id,'requests')
      const google=record.antigravity?agyProvider():''
      const antigravity=!!google&&!host.isPaused(google)
      const cap=Math.min(16,left)
      const options=['revise','review'].includes(move.action)?
        {model:'review',rework:move.action==='revise',claudeLimit:cap,focus:move.task,mandate:{open:plan.usable,google:antigravity?google:''}}:
        {model:'smart',limit:1,callLimit:cap,claudeLimit:cap,reuse:move.action==='draft',drafts:false,shared:false,
          antigravity,opus:record.opus,...(move.action==='retry'?{recover:move.task}:{}),mandate:{only:move.task,open:plan.usable}}
      count(move.key)
      const {queue,blocked}=host.plan(id,options)
      if(!queue.length){
        const reason=blocked.find(b=>b.id===move.task)?.reason??'changed'
        if(['cooldown','provider'].includes(reason))return pause(id,'provider')
        save(id,data=>{data.tries[move.key]=2})
        note(id,{kind:'blocked',task:move.task,reason})
        later(id)
        return
      }
      const first=queue[0]
      note(id,{kind:move.action,task:move.task,owner:first.owner,provider:first.provider,
        ...(first.policy?{reason:first.policy.rule}:{}),...(move.from?{from:move.from}:{}),
        ...(first.approach?{detail:'approach'}:{}),
        ...(move.action==='review'?{by:queue.map(q=>({role:q.owner,provider:q.provider}))}:{})})
      host.launch(id,queue,{mandate:true,spend(){
        // Every request checks the approval again. One run can hold several requests.
        save(id,data=>{
          if(!live.has(id)||data.state!=='active'||data.expires<=now()||data.used>=data.limit||scopeOf(id)!==data.scope)throw Error('stopped')
          data.used++
        })
      }})
    }catch(error){
      // Another writer may hold the board for a moment. Anything else stops for the owner.
      if(locked(error)){
        try{if(counted)save(id,data=>{data.tries[counted]--})}catch{/* Counted once too often. The owner can ask for another try. */}
        return later(id,1000)
      }
      try{pause(id,'changed')}catch{live.delete(id)}
    }
  }

  function settled(job){
    const {id,state}=job
    try{if(job.mandate&&live.has(id)){
      if(state.state==='stopped')pause(id,'owner')
      else if(state.error!=='stopped'){
        const failed=state.state==='failed'
        for(const issue of failed?[{id:state.current,reason:state.error}]:state.issues)
          note(id,{kind:'failed',...(issue.id?{task:issue.id}:{}),reason:issue.reason})
        save(id,data=>{data.streak=failed||state.issues.length?(data.streak??0)+1:0})
        if(load(id).streak>=3)pause(id,'failures')
      }
    }}finally{for(const other of live)later(other)}
  }

  function act(id,body){
    check(id!=='company',409)
    const {action}=body??{}
    const keys={start:['requests','antigravity','opus','scope','consent'],stop:[],resume:['scope'],extend:['requests'],
      accept:['task','folder'],fix:['task','folder'],known:['task','folder'],revise:['task','folder','note'],retry:['task']}[action]
    check(keys&&Object.keys(body).sort().join()===['action',...keys].sort().join())
    const amount=n=>Number.isInteger(n)&&n>=1&&n<=bounds.requests
    const record=load(id)
    if(action==='start'){
      check(typeof body.antigravity==='boolean'&&typeof body.opus==='boolean'&&amount(body.requests))
      check(body.consent===true,403)
      check(body.scope===scopeOf(id),412)
      check(!running(record,id)&&!host.busy(id),409)
      check(project(id).tasks.some(t=>t.status!=='done'),409)
      save(id,data=>{
        const log=data.log??[]
        for(const key of Object.keys(data))delete data[key]
        Object.assign(data,{version:1,state:'active',reason:'',limit:body.requests,used:0,antigravity:body.antigravity,opus:body.opus,
          created:now(),expires:now()+bounds.days*86400000,scope:body.scope,tries:{},polls:{},asked:{},known:{},answers:[],streak:0,
          log:[...log,{at:now(),kind:'start',detail:String(body.requests)}]})
      })
      live.add(id)
      later(id)
      return
    }
    check(record,409)
    if(action==='stop'){
      check(running(record,id),409)
      pause(id,'owner')
      host.cancel(id)
      return
    }
    if(action==='extend'){
      check(amount(body.requests))
      check(record.state!=='finished',409)
      save(id,data=>{data.limit+=body.requests;data.log.push({at:now(),kind:'extend',detail:String(body.requests)})})
      if(record.reason==='requests'&&record.expires>now()&&record.scope===scopeOf(id))go(id)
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
    const finished=record.state==='finished'
    check(!finished||action==='revise'&&record.expires>now(),409)
    const answer={action,task:body.task,folder:body.folder??'',note:body.note?.trim()??''}
    if(host.occupied()){
      check(finished||running(record,id),409)
      save(id,data=>{data.answers=[...(data.answers??[]).filter(a=>a.task!==answer.task),answer]})
    }else apply(id,answer)
    if(finished)go(id)
    else if(running(record,id))later(id)
  }
  function go(id){
    save(id,data=>{data.state='active';data.reason='';data.streak=0;data.log.push({at:now(),kind:'resume'})})
    live.add(id)
    later(id)
  }

  return {view,act,settled,strict,kick(id){if(live.has(id))later(id)},
    close(){closed=true;for(const timer of timers.values())clearTimeout(timer);live.clear()}}
}
