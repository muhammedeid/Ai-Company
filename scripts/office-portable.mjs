import {spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {path,root} from './common.mjs'
import {providerChecks} from './provider-checks.mjs'
import {refreshAgy} from '../apps/api/src/antigravity.mjs'

import {launchArgs,saveProfile} from './provider-profile.mjs'

const input=process.argv.slice(2)
if(input.includes('--save-profile')){
  if(input[0]!=='--save-profile')throw Error('Put --save-profile first, followed by provider flags only')
  saveProfile(root,input.slice(1))
  console.log('Created .local/providers.json. Run node scripts/office-portable.mjs --profile --check')
  process.exit(0)
}
const args=launchArgs(root,input,process.env)
const options=new Set(['--setup','--check','--start','--claude','--instinct'])
for(const arg of args){
  if(arg.startsWith('--agy=')){
    process.env.AI_COMPANY_AGY_MODEL=arg.slice(6)
    process.env.AI_COMPANY_ENABLE_AGY='1'
  }else if(!options.has(arg)){
    console.error('Usage: node scripts/office-portable.mjs [--setup] [--check] [--start] [--claude] [--instinct] [--agy=MODEL]\n'+
      'Saved choices: --save-profile FLAGS, then --profile --check or --profile --start')
    process.exit(1)
  }
}
const require=createRequire(path('apps/web/package.json'))
function run(file,params=[],cwd=root){
  const result=spawnSync(process.execPath,[file,...params],{stdio:'inherit',cwd,shell:false})
  if(result.status!==0)process.exit(result.status??1)
}
if(args.includes('--setup')){
  run(path('scripts/connect-agy.mjs'),['--apply'])
  run(path('scripts/connect-provider-settings.mjs'),['--apply'])
  run(path('tests/provider-status.test.mjs'))
  run(path('tests/agy-office.test.mjs'))
  const bin=(name,file)=>join(dirname(require.resolve(name+'/package.json')),'bin',file)
  run(bin('typescript','tsc'),['--noEmit'],path('apps/web'))
  run(bin('vite','vite.js'),['build'],path('apps/web'))
}
if(args.includes('--check')||!args.length){
  run(path('scripts/connect-agy.mjs'))
  run(path('scripts/connect-provider-settings.mjs'))
  console.log('Provider status on this host and flags for this launch:')
  for(const {name,enabled,status} of await providerChecks(args,undefined,input.includes('--profile')))console.log(name+' | '+status+' | '+(enabled?'requested':'disabled'))
  console.log('Office checks do not send prompts or verify quota.')
}
if(args.includes('--start')){
  for(const file of ['rooms.mjs','chat.mjs','worker.mjs','routing.mjs']){
    if(!readFileSync(path('apps/api/src/'+file),'utf8').startsWith('// Office Antigravity integration v1'))throw Error('Run --setup first')
  }
  if(process.env.AI_COMPANY_ENABLE_AGY==='1'){
    const status=await refreshAgy()
    if(status!=='signed-in')console.warn('Antigravity paused |',status,'| Office will continue. Reconnect in Settings after fixing the host.')
  }
  if(args.includes('--instinct'))process.env.AI_COMPANY_ENABLE_INSTINCT='1'
  run(path('apps/api/src/office.mjs'),args.includes('--claude')?['--claude']:[])
}
