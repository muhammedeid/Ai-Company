type Preset={model:string;shared:boolean;antigravity:boolean;balance:boolean;requireEvidence:boolean;ciBenchmark:boolean;reuse:boolean;drafts:boolean;limit:number;callLimit:number;claudeLimit:number;opus:boolean}
export const presets:Record<'economy'|'balanced'|'quality',Preset>
export function presetOf(config:object):string|undefined
