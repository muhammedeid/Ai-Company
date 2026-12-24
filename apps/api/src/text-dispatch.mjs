import {executionFor} from './harness.mjs'
import {wideText} from './antigravity.mjs'

const limits=(provider,artifactContext)=>!artifactContext?8000:provider.startsWith('agy:')?wideText:48000

// Dispatch one already authorized text request. No retries, fallback or shell access.
export function textDispatcher({claude,antigravity,instinct,local}) {
  return async function requestText({provider,role,prompt,consent,recheck,artifactContext=false,
    transport,key,executeClaude,preserveWhitespace=true,planning=false,harness='auto'}) {
    if (consent!==true || typeof recheck!=='function' || typeof prompt!=='string' ||
        !prompt.trim() || typeof provider!=='string' ||
        (role!==undefined && (typeof role!=='string'||!/^[-a-z0-9]+$/.test(role)))) {
      throw Error('Invalid text request')
    }
    const full=role===undefined ? prompt : 'Role: '+role+'\n'+prompt
    if (full.length>limits(provider,artifactContext) || full.includes('\0')) throw Error('Invalid prompt')
    const plan=executionFor(provider,harness)
    const request={prompt:full,consent,recheck,artifactContext}
    if (plan.id==='instinct-shared' && role) {
      recheck()
      return instinct(transport,key,role,prompt,recheck,preserveWhitespace)
    }
    if (plan.id==='claude-restricted') {
      recheck()
      return claude({...request,modelId:provider,...(planning?{planning}:{})},executeClaude)
    }
    if (plan.id==='antigravity-plan') {
      recheck()
      return antigravity({...request,provider})
    }
    if (plan.id==='local-model') {
      recheck()
      return local({...request,provider})
    }
    throw Error('Unsupported text provider')
  }
}
