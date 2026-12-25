import {randomUUID} from 'node:crypto'
import {understandPrompt,planPrompt,reviewPrompt,improvePrompt,readUnderstanding,readPlan,readVerdict,inspect,burden,decisions,planTopics,wayOf} from './plan-rules.mjs'

// One consent covers one idea: understand, ask the owner, plan, independent check, improve.
// The session lives in memory only. Nothing reaches the board before the owner saves the plan.
export const planLimit=6
const steps=['understanding','planning','repairing','checking','improving']
const working=s=>steps.includes(s?.phase)
const lasts=24*3600000
// Each text on its own. Quotes are escaped in JSON, which would hide a pattern that a later step refuses.
const texts=value=>typeof value==='string'?[value]:value&&typeof value==='object'?Object.values(value).flatMap(texts):[]

export function createPlanning({ask,staff,safe,now=Date.now}){
  let current
  const live=()=>current&&(working(current)||now()-current.at<lasts)?current:undefined

  function settle(s,phase,extra={}){Object.assign(s,{phase,at:now()},extra)}
  // Text from an AI is shown and stored, so a credential in it ends the step.
  function parse(reader,raw){
    const value=reader(raw)
    if(!texts(value).every(safe))throw Error('It contained something that looks like a credential. Describe access in plain words, without header examples.')
    return value
  }
  const handlers={
    understanding(s,raw){
      const {summary,questions,examples}=parse(text=>readUnderstanding(text,(s.examples??[]).map(e=>e.id)),raw)
      settle(s,questions.length?'questions':'planning',{summary,questions,chosen:examples})
    },
    planning(s,raw){
      try{s.plan=parse(text=>readPlan(text,staff()),raw)}
      catch(error){
        if(s.phase==='repairing')throw error
        return settle(s,'repairing',{problem:error.message})
      }
      const notes=inspect(s.plan,s.brief,s.lang,s.workshop)
      // Two tasks that pass the Office's own rules need no second opinion. The tester reads the idea later, and the owner can still ask for the check.
      // Words that may only name a topic do not decide this, because the owner answers for them on the next screen.
      if(!notes.length&&wayOf(s,planTopics(s)).short)return settle(s,'ready',{problem:'',notes,findings:[],verdict:'',open:[],review:'short',resume:'checking'})
      settle(s,'checking',{problem:'',notes})
    },
    checking(s,raw){
      const {verdict,findings,idea}=parse(readVerdict,raw)
      s.idea=s.plan.look?.length?idea:''
      // A remark next to an approval is shown to the owner but does not reopen the plan.
      if(verdict==='approve'&&!s.notes.length)return settle(s,'ready',{review:'approved',verdict,findings,open:[],kept:true})
      settle(s,'improving',{verdict,findings})
    },
    improving(s,raw){
      const plan=parse(text=>readPlan(text,staff()),raw)
      const open=inspect(plan,s.brief,s.lang,s.workshop)
      // One more round when the company's own rules are still broken. It uses what is left of the same limit.
      if(open.length&&!s.left.length&&s.used<planLimit)return settle(s,'improving',{plan,left:open})
      // A second round that made things worse is not used.
      if(s.left.length&&burden(plan,s.brief,s.workshop)>burden(s.plan,s.brief,s.workshop))return settle(s,'ready',{review:'improved',open:s.left})
      settle(s,'ready',{plan,review:'improved',open})
    }
  }
  handlers.repairing=handlers.planning

  function failed(s,reason){
    const resume=s.phase
    // A valid plan is kept when its check or its improvement did not arrive.
    if(resume==='checking')settle(s,'ready',{review:'missing',verdict:'',findings:[],open:s.notes,failure:reason,resume})
    else if(resume==='improving'&&s.left.length)settle(s,'ready',{review:'improved',open:s.left,failure:reason,resume:''})
    else if(resume==='improving')settle(s,'ready',{review:'open',open:[...s.notes,...s.verdict==='changes'?s.findings:[]],failure:reason,resume})
    else settle(s,'failed',{failure:reason,resume})
  }
  async function work(s){
    while(s===current&&working(s)){
      const step=s.phase
      if(s.used>=planLimit)return failed(s,'limit')
      const prompt=step==='understanding'?understandPrompt(s):step==='checking'?reviewPrompt(s,s.notes):
        step==='improving'?improvePrompt(s,staff()):planPrompt(s,staff(),s.problem)
      s.used++
      let raw
      try{
        raw=await ask({provider:step==='checking'?s.models.review:s.models.plan,prompt,
          recheck(){if(s!==current||s.phase!==step)throw Error('Planning stopped')}})
      }catch{
        if(s===current)failed(s,'provider')
        return
      }
      if(s!==current)return
      try{handlers[step](s,raw)}catch(error){s.problem=error.message;return failed(s,'format')}
    }
  }
  return {
    current:live,
    busy:()=>working(current),
    begin(input,models){
      current={ticket:randomUUID(),...input,models,phase:'understanding',at:now(),used:0,summary:'',questions:[],answers:[],plan:null,
        notes:[],findings:[],open:[],topics:[],full:false,review:'',verdict:'',left:[],problem:'',failure:'',resume:''}
      void work(current)
      return current
    },
    answer(s,answers){
      s.answers=s.questions.map((q,i)=>({question:q.question,answer:answers[i]}))
      settle(s,'planning')
      void work(s)
    },
    again(s){
      // A new ticket, so a window that still shows the earlier plan cannot save it with the new decisions.
      settle(s,s.resume,{ticket:randomUUID(),failure:'',resume:'',review:'',open:[],topics:[]})
      void work(s)
    },
    // The same reason for a new ticket: the other window did not see this decision.
    decide(s,topics){Object.assign(s,{ticket:randomUUID(),topics})},
    choose(s,full){Object.assign(s,{ticket:randomUUID(),full})},
    drop(){current=undefined},
    decisions
  }
}
