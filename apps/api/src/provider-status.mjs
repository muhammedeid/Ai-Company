import {history} from './benchmark-history.mjs'
import {records} from './staffing.mjs'
import { claudeModel, checkClaudeLogin } from './claude.mjs'
import { agyProvider, checkAgy, agyHold, refreshAgy } from './antigravity.mjs'

import {localProviders,checkLocal} from './local-models.mjs'

const statuses = new Set([
  'local-offline','local-missing',
  'disabled','missing','signed-in','signed-out','other-auth','selectable','unknown-model',
  'health-access-denied','health-unavailable','unhealthy','models-access-denied','models-unavailable',
  'timeout','invalid-response','launch-failed','unsupported-options','cli-error',
  'login-or-cli-check-failed','unavailable'
])

export function registerProviderStatus(app,{check,sensitive,transport,key,credentials,snapshot,circuit}) {
  let busy = false
  function configured() {
    const claude = ['sonnet','haiku','opus'].filter(modelId=>
      claudeModel({active:true,route:'claude-standard',modelId}))
    const instinct = process.env.AI_COMPANY_ENABLE_INSTINCT === '1'
    const google = agyProvider()
    const own = localProviders()
    return [
      {id:'claude',enabled:process.env.AI_COMPANY_ENABLE_CLAUDE==='1',models:claude},
      {id:'instinct',enabled:instinct,models:instinct?['instinct']:[]},
      {id:'antigravity',enabled:process.env.AI_COMPANY_ENABLE_AGY==='1'&&!agyHold(),
        ...(agyHold()?{pausedReason:agyHold()}:{}),
        models:google && !sensitive(google) && !credentials.test(google)?[google]:[]},
      ...(own.length?[{id:'local',enabled:true,models:own}]:[])
    ]
  }
  async function diagnose({id,enabled,models}) {
    if (!enabled) return 'disabled'
    try {
      if (id==='claude') return await checkClaudeLogin()
      if (id==='local') return await checkLocal()
      if (id==='antigravity') {
        const status=await checkAgy()
        return status==='signed-in'&&!models.length?'unknown-model':status
      }
      const {checkLocalWrapper}=await import('../../../scripts/check-instinct.mjs')
      return (await checkLocalWrapper({fetchImpl:transport,apiKey:key})).status
    } catch { return 'unavailable' }
  }
  app.get('/v1/providers',async()=>({history,records:records(),providers:configured().map(p=>({...p,activity:snapshot(p.id),circuit:circuit(p.id),status:'unchecked'}))}))
  app.post('/v1/providers/check',{bodyLimit:32},async req=>{
    const reconnect=req.body?.reconnect==='antigravity'
    check(req.body && typeof req.body==='object' && !Array.isArray(req.body) && Object.keys(req.body).length===(reconnect?1:0))
    if(reconnect)check(Boolean(agyHold()),409)
    check(!busy,409)
    busy=true
    try {
      const result=reconnect?await refreshAgy():'unchecked'
      const providers=await Promise.all(configured().map(async p=>{
        const status=reconnect?(p.id==='antigravity'?result:'unchecked'):await diagnose(p)
        if(status==='unchecked')return {...p,activity:snapshot(p.id),circuit:circuit(p.id),status}
        return {...p,activity:snapshot(p.id),circuit:circuit(p.id),status:statuses.has(status)?status:'unavailable'}
      }))
      return {providers,history}
    } finally { busy=false }
  })
}
