import {decide} from './routing.mjs'

// Two owner-observed synthetic probes, one response per provider per probe.
// Each tuple is [correct, total, end-to-end milliseconds]. No live quota data.
const observations={
  sonnet:[[5,5,5023],[8016,8016,3026]],
  'agy:gemini-4-hydrogen-medium':[[5,5,16878],[8016,8016,14442]],
  instinct:[[5,5,18455],[8016,8016,19296]]
}
export function decideBatch(task,providers,options,used){
  const base=decide(task,providers,options,used)
  if(options.ciBenchmark!==true||base.hold||!['routine','implementation'].includes(base.tier))return base
  const text=[task.title,task.acceptance].join(' ').normalize('NFKC')
  if(!/\bCI\b/i.test(text))return base
  const probe=/\bretr(?:y|ies)\b|إعادة المحاولة/i.test(text)?1:
    /\bclassif(?:y|ication)\b|تصنيف/i.test(text)?0:-1
  if(probe<0)return base
  // Never expand shared-bot access. Keep unmeasured routes under the normal policy.
  const eligible=[base.provider]
  if(!Object.hasOwn(observations,base.provider))return base
  if(providers.includes('sonnet')&&used<options.claudeLimit)eligible.push('sonnet')
  const ranked=[...new Set(eligible)].map(provider=>({provider,score:observations[provider][probe]}))
    .filter(({score:[correct,total]})=>correct===total)
    .sort((a,b)=>a.score[2]-b.score[2])
  if(ranked.length<2)return base
  const {provider,score:[correct,total,ms]}=ranked[0]
  return {...base,provider,benchmark:{correct,total,ms,previous:base.provider}}
}
