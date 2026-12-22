// Owner-facing run modes. None enables a shared bot or accepts unreviewed input.
const base={model:'smart',shared:false,antigravity:false,balance:false,requireEvidence:false,ciBenchmark:false,reuse:true,drafts:false}
export const presets={
  economy:{...base,limit:1,callLimit:1,claudeLimit:1,opus:false},
  balanced:{...base,limit:3,callLimit:16,claudeLimit:2,opus:false},
  quality:{...base,limit:3,callLimit:16,claudeLimit:3,opus:true}
}
export function presetOf(config){
  return Object.keys(presets).find(name=>Object.entries(presets[name]).every(([key,value])=>config[key]===value))
}
