import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {realpathSync,openSync,closeSync,readSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {mkdtempSync,lstatSync,rmdirSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join,isAbsolute,basename} from 'node:path'

const native=process.platform==='win32'?'agy.exe':'agy'
const portable=fileURLToPath(new URL('../../../.local/agy/bin/agy.exe',import.meta.url))
// Google CLI Windows x64 1.5.32. Never execute arbitrary files from a checkout.
const release='4a5492fed2cf8ee1b1fd3918c8ea321652847832eacbe7140ae5a66f168303e5b9ed3da0383789e705b58c0048dd1f164839e26219a08e61e0c6670d16e3a3e9'
let verified
function verifyPortable(stat,file){
  if(stat.size!==310732544)return false
  const key=[stat.dev,stat.ino,stat.mtimeMs,stat.ctimeMs].join('|')
  if(verified===key)return true
  const fd=openSync(file,'r')
  try{
    const hash=createHash('sha512'),chunk=Buffer.alloc(1024*1024)
    let count
    while((count=readSync(fd,chunk,0,chunk.length,null)))hash.update(chunk.subarray(0,count))
    if(hash.digest('hex')!==release)return false
    verified=key
    return true
  }finally{closeSync(fd)}
}
export function findAgy(){
  const override=process.env.AI_COMPANY_AGY_PATH
  const locations=override?[override]:[
    ...(process.platform==='win32' && process.env.LOCALAPPDATA?[join(process.env.LOCALAPPDATA,'agy','bin',native)]:[]),
    ...(process.platform==='win32' && process.arch==='x64'?[portable]:[]),
    join(homedir(),'.local','bin',native),
    join(homedir(),'.antigravity','bin',native),
    '/usr/local/bin/agy','/usr/bin/agy'
  ]
  return locations.find(file=>{
    if(!isAbsolute(file)||basename(file).toLowerCase()!==native||file.startsWith('\\\\'))return false
    if(process.platform==='win32'&&!/^[a-z]:[\\/]/i.test(file))return false
    try{
      const stat=lstatSync(file)
      if(!stat.isFile())return false
      if(process.platform!=='win32')return true
      const resolved=realpathSync.native(file).toLowerCase()
      if(!/^[a-z]:[\\/]/i.test(resolved))return false
      let local=portable.toLowerCase()
      try{local=realpathSync.native(portable).toLowerCase()}catch{}
      return resolved!==local||verifyPortable(stat,file)
    }catch{return false}
  })
}

let pinned
function trusted(file){
  const stat=lstatSync(file,{bigint:true})
  const key=[file,stat.dev,stat.ino,stat.size,stat.mtimeNs].join('|')
  pinned??=key
  return pinned===key
}
// Google reads whole deliveries as text, because it cannot open a folder.
export const wideText=160000
export function agyProvider(){
  return agyHold() ? null : configuredAgy()
}

export function agyHold(){
  if(process.env.AI_COMPANY_ENABLE_AGY!=='1')return ''
  const reason=process.env.AI_COMPANY_AGY_HOLD
  return ['missing','signed-out','unknown-model','login-or-cli-check-failed'].includes(reason)?reason:''
}

export async function refreshAgy(check=checkAgy,configured=configuredAgy,find=findAgy){
  if(process.env.AI_COMPANY_ENABLE_AGY!=='1')return 'disabled'
  let reason='login-or-cli-check-failed'
  try{
    const file=find()
    const model=file&&configured()
    if(!file)reason='missing'
    else if(!model)reason='unknown-model'
    else {
      const status=await check()
      if(status==='signed-in'&&file===find()&&model===configured()){
        delete process.env.AI_COMPANY_AGY_HOLD
        return status
      }
      if(status==='signed-out'||status==='missing')reason=status
    }
  }catch{ /* Keep unexpected CLI details out of the UI. */ }
  process.env.AI_COMPANY_AGY_HOLD=reason
  return reason
}

function configuredAgy(){
  if(process.env.AI_COMPANY_ENABLE_AGY!=='1')return null
  const file=findAgy()
  const model=process.env.AI_COMPANY_AGY_MODEL
  if(process.env.AI_COMPANY_ENABLE_AGY==='1' && /^[a-zA-Z0-9][a-zA-Z0-9 ._()-]{0,79}$/.test(model||'') &&
     model===model.trim() && file && trusted(file))return 'agy:'+model
  return null
}

function run(file,args,options,input){
  return new Promise((resolve,reject)=>{
    const child=execFile(file,args,options,(err,stdout,stderr)=>{
      if(err?.code===1&&args[0]==='login'&&/not signed in/i.test(stdout+' '+stderr))return reject(Error('signed-out'))
      if(err)return reject(Error('Antigravity unavailable'))
      resolve(stdout)
    })
    child.stdin?.on('error',()=>reject(Error('Antigravity input unavailable')))
    child.stdin?.end(input)
  })
}

async function isolated(action){
  const env={}
  for(const name of ['HOME','USERPROFILE','LOCALAPPDATA','APPDATA','SystemRoot','TMP','TEMP','LANG','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS']){
    if(process.env[name])env[name]=process.env[name]
  }
  const cwd=mkdtempSync(join(tmpdir(),'office-agy-'))
  try{return await action({cwd,env,encoding:'utf8',windowsHide:true,shell:false,timeout:12000,killSignal:'SIGKILL',maxBuffer:65536})}
  finally{try{rmdirSync(cwd)}catch{}}
}

export async function checkAgy(){
  const file=findAgy()
  if(!file)return 'missing'
  try{
    return await isolated(async opts=>{
      await run(file,['login','--status'],opts,'')
      return 'signed-in'
    })
  }catch(error){return error.message==='signed-out'?'signed-out':'login-or-cli-check-failed'}
}

export async function completeAgy({provider,prompt,consent,recheck=()=>{},artifactContext=false},execute=run){
  const file=findAgy()
  if(!file||!provider||provider!==agyProvider()||consent!==true||typeof prompt!=='string'||
     !prompt.trim()||prompt.includes('\0')||prompt.length>(artifactContext?wideText:8000))throw Error('Antigravity request unavailable')
  // A long delivery takes longer to read.
  const seconds=prompt.length>48000?240:85
  return isolated(async opts=>{
    await execute(file,['login','--status'],opts,'')
    if(file!==findAgy()||provider!==agyProvider())throw Error('Antigravity changed')
    recheck()
    const settings={toolPermission:'strict',permissions:{deny:['command(*)','read_file(*)','write_file(*)','read_url(*)','execute_url(*)','mcp(*)']}}
    const args=['--model',provider.slice(4),'--mode','plan','--sandbox','--disable-slash-commands',
      '--settings',JSON.stringify(settings),'--input-format','stream-json','--output-format','stream-json','--print-timeout',seconds+'s']
    const raw=await execute(file,args,{...opts,timeout:(seconds+10)*1000,maxBuffer:1048576},
      JSON.stringify({event:'user',message:{content:prompt}})+'\n')
    const events=raw.trim().split(/\r?\n/).map(line=>JSON.parse(line))
    const results=events.filter(e=>e.event==='result')
    const result=results[0]?.result
    if(events[0]?.init?.permission_mode!=='strict'||events[0]?.event!=='init'||
      events.some(e=>e.event==='step_update'&&!['user_input','agent_response'].includes(e.step_update?.step_type))||events.at(-1)?.event!=='result'||results.length!==1||
      events.some(e=>!['init','result','step_update'].includes(e.event))||
      result?.status!=='SUCCESS'||result.num_turns!==1||typeof result.response!=='string'||
      !result.response.trim()||result.response.length>(artifactContext?48000:8000))throw Error('Invalid result')
    recheck()
    return result.response
  }).catch(()=>{throw Error('Antigravity unavailable')})
}
