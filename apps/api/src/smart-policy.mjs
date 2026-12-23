import {observation} from './benchmark-history.mjs'
import {classify} from './routing.mjs'
import {decideBatch} from './ci-routing.mjs'

// This augments preview metadata only. It never opts into a provider or increases a budget.
export function sensitiveContext(parts){
  const title=parts.filter(v=>typeof v==='string').join('\n')
  return ['sensitive','critical'].includes(classify({title}))
}

// Preview only. Narrow batch preferences without allowing a new shared route.
export function suggestAlternative(task,providers,options,used,calls,paused,isPaused){
  if(options.recover!==undefined||calls>=(options.callLimit??16)||!isPaused(paused))return
  const antigravity=options.antigravity===true&&!paused.startsWith('agy:')
  const fallback=planSmart(task,providers,{...options,shared:false,ciBenchmark:false,antigravity},used)
  if(fallback.hold||fallback.provider==='instinct'||isPaused(fallback.provider))return
  return {provider:fallback.provider,antigravity}
}

export function planSmart(task,providers,options,used,parts=[]){
  const decision=decideBatch(task,providers,options,used)
  const {provider,tier}=decision
  if(decision.hold)return decision
  if(provider==='instinct'&&sensitiveContext(parts))return {...decision,hold:'privateContext'}
  const rule=decision.benchmark?'ciSample':provider==='instinct'?'shared':
    provider.startsWith('local:')?'local':provider.startsWith('agy:')?'plan':provider==='opus'?'opus':provider==='haiku'?'routine':
    ['critical','sensitive'].includes(tier)?'risk':'standard'
  const policy={rule}
  if(decision.evidence){
    const {passed,total}=decision.evidence
    policy.evidence={passed,total}
  }
  if(['sonnet','haiku','opus'].includes(provider)){
    policy.call=used+1
    policy.limit=options.claudeLimit
  }
  // A single synthetic run is informational. It is not a provider ranking.
  const sample=observation('implementation',provider)
  const text=[task.title,task.acceptance].join(' ').normalize('NFKC')
  if(['routine','implementation'].includes(tier)&&/\bCS1002\b/i.test(text)&&/\bNETSDK1045\b/i.test(text)&&
      /\bclassif(?:y|ier|ication)\b|تصنيف/i.test(text)&&
      sample){
    const {run,passed,total,ms}=sample
    policy.sample={run,passed,total,ms}
  }
  return {...decision,policy}
}
