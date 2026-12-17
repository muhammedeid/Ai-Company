import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,lstatSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline/promises'
import {brief} from './harness-bench.mjs'

export const prompt=brief+'\nReturn only the complete JavaScript source as plain text. Do not use Markdown or tools.'
const repo='muhammedeid/Ai-Company'
const system='Reply only with text. Never perform actions or claim to have run tools.'
const model='gemini-4-hydrogen-medium'
const routes={
  'claude-code':{model:'sonnet',mode:'restricted',system},
  antigravity:{model:'agy:'+model,mode:'plan',system:''}
}
const sha=value=>createHash('sha256').update(value).digest('hex')
const root=fileURLToPath(new URL('../',import.meta.url))
function route(id){
  if(typeof id!=='string'||!Object.hasOwn(routes,id))throw Error('Unsupported route')
  return routes[id]
}
function folder(id){
  route(id)
  let path=root
  for(const part of ['.local','harness-bench-v1',id]){
    path=join(path,part)
    if(!existsSync(path))mkdirSync(path,{mode:0o700})
    if(!lstatSync(path).isDirectory())throw Error('Unexpected folder')
  }
  return path
}
function validate(r){
  const t=route(r.id)
  if(r.model!==t.model||r.mode!==t.mode||r.promptHash!==sha(t.system+'\n'+prompt)||
    typeof r.source!=='string'||!r.source.trim()||Buffer.byteLength(r.source)>16384||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|-----BEGIN .*PRIVATE KEY-----|gh[pousr]_|github_pat_|sk-[\w-]{20,}/.test(r.source)||
    r.hash!==sha(r.source)||!Number.isSafeInteger(r.ms)||r.ms<0)throw Error('Invalid receipt')
  return {id:r.id,model:r.model,mode:r.mode,promptHash:r.promptHash,hash:r.hash,ms:r.ms,source:r.source}
}
export async function collect(id,{check,send,confirm,reserve,save,log}){
  const t=route(id)
  if(await check()!=='signed-in')throw Error('Login required')
  log([id,t.model,t.mode,t.system,prompt].filter(Boolean).join('\n'))
  if(await confirm('Included quota only. Type SEND for one request or Enter to stop: ')!=='SEND')return false
  const promptHash=sha(t.system+'\n'+prompt)
  reserve(promptHash)
  const start=performance.now()
  const source=await send(prompt)
  const ms=Math.round(performance.now()-start)
  const result=validate({id,model:t.model,mode:t.mode,source,hash:sha(source),ms,promptHash})
  save(result)
  log(id+' | '+ms+' ms | SHA256 '+result.hash+' | saved locally for review')
  return true
}
async function adapter(id){
  if(id==='claude-code'){
    const api=await import('../apps/api/src/claude.mjs')
    api.enableClaude()
    return {check:()=>api.checkClaudeLogin(),send:prompt=>api.completeClaude({modelId:'sonnet',prompt,consent:true})}
  }
  if(id!=='antigravity')throw Error()
  process.env.AI_COMPANY_ENABLE_AGY='1'
  process.env.AI_COMPANY_AGY_MODEL=model
  const api=await import('../apps/api/src/antigravity.mjs')
  return {check:()=>api.agyProvider()==='agy:'+model?api.checkAgy():'unavailable',
    send:prompt=>api.completeAgy({provider:'agy:'+model,prompt,consent:true})}
}
export function unpack(value){
  if(typeof value!=='string'||Buffer.byteLength(value)>55000)throw Error()
  const rows=JSON.parse(value)
  if(!Array.isArray(rows)||!rows.length||rows.length>2)throw Error()
  const results=rows.map(validate)
  if(new Set(results.map(r=>r.id)).size!==rows.length)throw Error()
  return results
}
function stage(){
  const env=process.env
  if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||
     env.GITHUB_REPOSITORY!==repo||env.GITHUB_REF!=='refs/heads/main')throw Error()
  const event=JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8'))
  const rows=unpack(event.inputs.reviewed)
  if(existsSync(join(root,'.local','harness-bench-v1')))throw Error()
  for(const r of rows){
    writeFileSync(join(folder(r.id),'solution.cjs'),r.source,{flag:'wx',mode:0o600})
    console.log(r.id,r.model,r.mode,'reported generation ms',r.ms,r.hash)
  }
}
async function main(args){
  const [mode,only]=args
  if(!args.length){console.log('Preview only. Claude system message:',system,'\nShared request:',prompt);return}
  if(mode==='--stage'&&args.length===1)return stage()
  if(!['--collect','--score'].includes(mode)||args.length>2||!process.stdin.isTTY||!process.stdout.isTTY)throw Error()
  const ids=only?[only]:Object.keys(routes)
  const rl=createInterface({input:process.stdin,output:process.stdout})
  const confirm=q=>rl.question(q)
  const rows=[]
  try{
    for(const id of ids){
      const path=folder(id),file=join(path,'receipt.json'),lock=join(path,'attempt.json')
      if(mode==='--score'){
        if(!existsSync(file))continue
        const stat=lstatSync(file)
        if(!stat.isFile()||stat.size>55000)throw Error()
        const r=validate(JSON.parse(readFileSync(file,'utf8')))
        if(r.id!==id)throw Error()
        console.log(id,r.hash,r.mode,r.ms,'ms\nReview the full synthetic submission:\n',r.source)
        rows.push(r)
        continue
      }
      if(existsSync(lock)||existsSync(file)){console.log(id,existsSync(file)?'Already captured':'Previous attempt unresolved. No retry.');continue}
      const ok=await collect(id,{...await adapter(id),confirm,log:console.log,
        reserve:promptHash=>writeFileSync(lock,JSON.stringify({promptHash,at:new Date().toISOString()}),{flag:'wx',mode:0o600}),
        save:r=>writeFileSync(file,JSON.stringify(r),{flag:'wx',mode:0o600})})
      if(!ok)return
    }
    if(mode!=='--score')return
    const reviewed=JSON.stringify(rows)
    unpack(reviewed)
    if(await confirm('Only trusted synthetic code. GitHub retains workflow inputs. Submit displayed code and metadata to muhammedeid/Ai-Company main for Docker grading within included minutes? Type SCORE: ')!=='SCORE')return
    execFileSync('gh',['workflow','run','harness-score.yml','--repo','github.com/'+repo,'--ref','main','--json'],
      {input:JSON.stringify({reviewed}),stdio:['pipe','inherit','pipe'],timeout:30000,windowsHide:true})
    console.log('Check https://github.com/'+repo+'/actions/workflows/harness-score.yml')
  }finally{rl.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main(process.argv.slice(2)).catch(()=>{
  console.error('Stopped. Check route, login, receipt or workflow. No automatic retry. Check Actions before resubmitting.')
  process.exitCode=1
})
