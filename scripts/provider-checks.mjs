import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {path} from './common.mjs'
import {checkLocalWrapper} from './check-instinct.mjs'
import {checkAgy,agyProvider} from '../apps/api/src/antigravity.mjs'

// Isolate the Claude diagnostic because it temporarily enables the CLI.
async function claudeStatus(){
  try{
    const {stdout}=await promisify(execFile)(process.execPath,[path('scripts/check-claude.mjs')],{windowsHide:true,timeout:45000})
    return /status=signed-in\s*$/.test(stdout)?'signed-in':'unknown'
  }catch(error){
    return error.stdout?.match(/status=([a-z-]+)\s*$/)?.[1]??'unavailable'
  }
}
export async function providerChecks(args,checks=[
  ['Instinct',args.includes('--instinct')||process.env.AI_COMPANY_ENABLE_INSTINCT==='1',async()=> (await checkLocalWrapper({apiKey:process.env.WRAPPER_API_KEY})).status],
  ['Claude',args.includes('--claude')||process.env.AI_COMPANY_ENABLE_CLAUDE==='1',claudeStatus],
  ['Antigravity',process.env.AI_COMPANY_ENABLE_AGY==='1',async()=>{
    const status=await checkAgy()
    return status==='signed-in'&&!agyProvider()&&process.env.AI_COMPANY_ENABLE_AGY==='1'?'signed-in, check model':status
  }]
],onlyEnabled=false){
  return Promise.all(checks.map(async ([name,enabled,check])=>{
    if(onlyEnabled&&!enabled)return {name,enabled,status:'disabled'}
    let status
    try{status=await check()}catch{status='unavailable'}
    return {name,enabled,status}
  }))
}
