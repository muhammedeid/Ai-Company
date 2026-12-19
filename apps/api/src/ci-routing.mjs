import {decide} from './routing.mjs'
import {observation} from './benchmark-history.mjs'
export function decideBatch(task,providers,options,used){
  const base=decide(task,providers,options,used)
  if((options.ciBenchmark!==true&&options.requireEvidence!==true)||base.hold||!['routine','implementation'].includes(base.tier))return base
  const text=[task.title,task.acceptance].join(' ').normalize('NFKC')
  if(!/\bCI\b/i.test(text))return base
  const probe=/\bretr(?:y|ies)\b|إعادة المحاولة/i.test(text)?'retry':
    /\bclassif(?:y|ication)\b|تصنيف/i.test(text)?'classify':null
  if(!probe)return base
  if(options.requireEvidence===true){
    const sample=observation(probe,base.provider)
    if(!sample||sample.total<=0||sample.passed!==sample.total)return {...base,hold:'evidence'}
    if(!options.ciBenchmark)return {...base,evidence:sample}
  }
  // Never expand shared-bot access. Keep unmeasured routes under the normal policy.
  const eligible=[base.provider]
  if(!observation(probe,base.provider))return base
  if(providers.includes('sonnet')&&used<options.claudeLimit)eligible.push('sonnet')
  const ranked=[...new Set(eligible)].map(provider=>({provider,score:observation(probe,provider)}))
    .filter(({score})=>score&&score.passed===score.total)
    .sort((a,b)=>a.score.ms-b.score.ms)
  if(ranked.length<2)return options.requireEvidence?{...base,evidence:observation(probe,base.provider)}:base
  const {provider,score:{passed:correct,total,ms}}=ranked[0]
  return {...base,provider,...(options.requireEvidence?{evidence:ranked[0].score}:{}),benchmark:{correct,total,ms,previous:base.provider}}
}
