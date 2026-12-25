import { execFile, spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { clearFolder } from './artifacts.mjs'

const aliases = ['sonnet','haiku','opus']

export function enableClaude() {
  process.env.AI_COMPANY_CLAUDE_PATH ||= join(homedir(),'.local','bin',process.platform==='win32'?'claude.exe':'claude')
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
}

function executable() {
  const file = process.env.AI_COMPANY_CLAUDE_PATH
  if (process.env.AI_COMPANY_ENABLE_CLAUDE !== '1' || !file || !isAbsolute(file)) return
  if (process.platform === 'win32') {
    if (!/^[a-z]:[\\/]/i.test(file) || basename(file).toLowerCase() !== 'claude.exe') return
  } else if (basename(file) !== 'claude') return
  try { if (lstatSync(file).isFile()) return file } catch {}
}

export function claudeModel(a) {
  if (!a.active || !['claude-standard','claude-opus'].includes(a.route)) return null
  const model = a.modelId || (a.route === 'claude-standard' ? 'sonnet' : 'opus')
  return aliases.includes(model) && executable() ? model : null
}

class CheckFailure extends Error {}

function run(file, args, options, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, options, (err, stdout, stderr) => {
      stdout = stdout.trim()
      if (err?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return reject(new CheckFailure('output-buffer-limit'))
      if (err?.killed) return reject(new CheckFailure('timeout'))
      if (err && typeof err.code === 'string') return reject(new CheckFailure('launch-failed'))
      if (err) {
        if (args.includes('auth') && err.code === 1) {
          try { if (JSON.parse(stdout)?.loggedIn === false) return resolve({ loggedIn:false }) } catch {}
        }
        if (/unknown option|unrecognized option|unexpected argument|unknown argument/i.test(stderr)) {
          return reject(new CheckFailure('unsupported-options'))
        }
        return reject(new CheckFailure('cli-error'))
      }
      if (args[0] === '--version') return resolve(stdout)
      try { resolve(JSON.parse(stdout)) } catch { reject(new CheckFailure('invalid-response')) }
    })
    // Status and version commands may exit before stdin is opened. Close
    // without writing an empty string and preserve the actual exit result.
    child.stdin?.on('error', () => {
      if (input && child.exitCode === null) child.kill('SIGKILL')
    })
    if (input) child.stdin?.end(input)
    else child.stdin?.end()
  })
}

// Local diagnostic wrapper. Report fixed categories only, never command output or input.
export function observeClaude(report, execute=run) {
  return async (file,args,options,input)=>{
    const phase=args.includes('auth')?'login':'request'
    let value
    try {
      value=await execute(file,args,options,input)
    } catch (err) {
      const reason=err instanceof CheckFailure ? err.message : 'unavailable'
      report(phase,reason)
      throw err
    }
    let reason='ok'
    if(phase==='login'){
      if(value?.loggedIn===false)reason='signed-out'
      else if(value?.loggedIn!==true)reason='invalid-response'
      else if(value.authMethod!=='claude.ai')reason='other-auth'
    }else if(value?.type!=='result'||value.subtype!=='success'||value.is_error!==false){
      reason='unsuccessful-result'
    }else if(typeof value.result!=='string'||!value.result.trim()){
      reason='empty-result'
    }else if(value.result.length>8000){
      reason='result-too-long'
    }
    report(phase,reason)
    return value
  }
}

async function inWorkspace(action) {
  const cwd = mkdtempSync(join(tmpdir(),'office-claude-'))
  const env = { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1', CLAUDE_CODE_SKIP_PROMPT_HISTORY:'1' }
  for (const key of ['HOME','USERPROFILE','SystemRoot','LOCALAPPDATA','APPDATA','TMP','TEMP','LANG']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const opts = { cwd, env, shell:false, windowsHide:true, timeout:20000, killSignal:'SIGKILL',
    encoding:'utf8', maxBuffer:65536 }
  try { return await action(opts) }
  finally {
    // Only remove our empty directory. Never recursively delete CLI-created files.
    try { rmdirSync(cwd) } catch {}
  }
}

async function login(file, opts, execute) {
  const flags = ['--safe-mode','--restricted']
  let auth
  try {
    auth = await execute(file,['auth','status',...flags],opts,'')
  } catch (err) {
    // Some command parsers accept global options only before the subcommand.
    if (!(err instanceof CheckFailure) || err.message !== 'unsupported-options') throw err
    auth = await execute(file,[...flags,'auth','status'],opts,'')
  }
  if (auth?.loggedIn === false) return 'signed-out'
  if (auth?.loggedIn !== true || typeof auth.authMethod !== 'string') return 'invalid-response'
  return auth.authMethod === 'claude.ai' ? 'signed-in' : 'other-auth'
}

// An explicit local check only. No account fields, model calls or project data.
export async function checkClaudeLogin(execute = run) {
  if (process.env.AI_COMPANY_ENABLE_CLAUDE !== '1') return 'disabled'
  const file = executable()
  if (!file) return 'missing'
  try { return await inWorkspace(opts => login(file,opts,execute)) }
  catch (err) { return err instanceof CheckFailure ? err.message : 'unavailable' }
}

// Emit only the numeric version of the exact executable used by the office.
export async function diagnoseClaude() {
  const file = executable()
  if (!file) return { version:null, status:'missing' }
  let version = null
  try {
    const output = await inWorkspace(opts => run(file,['--version'],opts,''))
    version = /^(?:v)?(\d{1,5}\.\d{1,5}\.\d{1,5})\b/.exec(output)?.[1] ?? null
    if (version) {
      const [major,minor,patch] = version.split('.').map(Number)
      if (major < 2 || (major === 2 && (minor < 1 || (minor === 1 && patch < 248)))) {
        return { version, status:'update-required' }
      }
    }
  } catch (err) {
    return { version, status:err instanceof CheckFailure ? err.message : 'unavailable' }
  }
  return { version, status:await checkClaudeLogin() }
}

// The file tools of a workshop. There is no command, network or agent tool, and `--restricted`
// confines these to the working folder. `proveWorkshop` checks that on this computer first.
// Messages go in and answers come out line by line, so that one session can take several of them.
export function workshopArgs(modelId,write){
  const tools=write?'Read,Write,Edit,Glob,Grep':'Read,Glob,Grep'
  return ['-p','--safe-mode','--restricted','--model',modelId,'--input-format','stream-json','--output-format','stream-json','--verbose','--tools',tools,
    '--allowedTools',...(write?['Read(./**)','Edit(./**)']:['Read(./**)']),'--strict-mcp-config','--mcp-config','{"mcpServers":{}}',
    '--disable-slash-commands','--no-chrome','--no-session-persistence','--settings','{"disableAllHooks":true,"autoMemoryEnabled":false}',
    '--permission-mode','dontAsk','--max-turns',write?'90':'50']
}

// The program stays open here and answers message after message. Each answer ends with a line that holds its result.
const longest=33554432
function talk(file,args,{cwd,env,signal}){
  const child=spawn(file,args,{cwd,env,shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']})
  let rest='',waiting,over=false
  const end=reason=>{over=true;waiting?.reject(new CheckFailure(reason));waiting=undefined}
  const stop=(reason='stopped')=>{end(reason);child.kill('SIGKILL')},halt=()=>stop()
  const gone=new Promise(resolve=>{
    child.on('error',()=>{end('launch-failed');resolve()})
    // Its last words can still arrive after its end. They are complete at `close`, which another program could hold back.
    child.on('exit',()=>{resolve();setTimeout(end,1000,'cli-error').unref()})
    child.on('close',()=>end('cli-error'))
  })
  child.stdin?.on('error',()=>{})
  child.stdout?.setEncoding('utf8').on('data',part=>{
    const lines=part.split('\n')
    lines[0]=rest+lines[0]
    rest=lines.pop()
    if(rest.length>longest)return stop('output-buffer-limit')
    // The other lines repeat what it reads and writes, also whole pictures. They are dropped unread.
    for(const line of lines)if(/"type"\s*:\s*"result"/.test(line)){
      let row
      try{row=JSON.parse(line)}catch{continue}
      if(row?.type==='result'){waiting?.resolve(row);waiting=undefined}
    }
  })
  if(signal?.aborted)halt()
  else signal?.addEventListener('abort',halt,{once:true})
  return {
    open:()=>!over&&child.exitCode===null&&child.signalCode===null,
    send:(text,limit)=>new Promise((resolve,reject)=>{
      if(over||waiting)return reject(new CheckFailure('cli-error'))
      const timer=setTimeout(()=>stop('timeout'),limit)
      waiting={resolve(row){clearTimeout(timer);resolve(row)},reject(error){clearTimeout(timer);reject(error)}}
      child.stdin.write(JSON.stringify({type:'user',message:{role:'user',content:[{type:'text',text}]}})+'\n')
    }),
    // Without further messages it ends by itself. Its folder can be deleted only after that.
    async close(){
      signal?.removeEventListener('abort',halt)
      child.stdin?.end()
      await Promise.race([gone,delay(2000,undefined,{ref:false})])
      stop()
      await gone
      child.stdout?.destroy()
    }
  }
}
// Tests give a function that answers one message. A call that fails ends the session, as a time limit does.
const oneByOne=execute=>(file,args,options)=>{
  let turn=0,over=false
  return {open:()=>!over,async close(){over=true},
    async send(text,timeout){try{return await execute(file,args,{...options,timeout,turn:++turn},text)}catch(error){over=true;throw error}}}
}

// The place of one employee during one step. The session that stays open in it still knows the task, its files and its
// reasons when the next message comes. Nothing of it is saved on this computer.
export function takeSeat(){
  const seat={line:undefined,open:()=>!!seat.line?.open(),async close(){const {line}=seat;seat.line=undefined;await line?.close()}}
  return seat
}
// One message in a bounded working session inside `cwd`, a folder that the Office created for this task.
// With a `seat` the session waits there for another message until the caller closes it. An open session hears `next`,
// and a new one hears `prompt`, which holds the whole task.
export async function workClaude({modelId,prompt,next=prompt,consent,cwd,write=false,signal,recheck=()=>{},seat,wait=write?1500000:600000},execute){
  const file=executable(),place=seat??takeSeat(),known=place.open(),text=known?next:prompt
  if(!file||consent!==true||!aliases.includes(modelId)||typeof text!=='string'||!text.trim()||text.length>90000||
      text.includes('\0')||typeof cwd!=='string'||!isAbsolute(cwd))throw Error('Claude workshop unavailable')
  try{
    // The owner may sign out between two messages, so an open session is asked too.
    await inWorkspace(async opts=>{
      if(await login(file,opts,execute??run)!=='signed-in')throw Error()
      recheck()
      if(known)return
      await place.close()
      place.line=(execute?oneByOne(execute):talk)(file,workshopArgs(modelId,write),{cwd,env:opts.env,signal})
    })
    const result=await place.line.send(text,wait)
    if(result?.type!=='result'||result.subtype!=='success'||result.is_error!==false||typeof result.result!=='string'||result.result.length>60000)throw Error()
    const count=n=>Number.isSafeInteger(n)&&n>=0?n:0
    return {text:result.result.trim(),turns:count(result.num_turns),output:count(result.usage?.output_tokens)}
  }catch{
    // Nobody knows what a session still holds after a failure, so the next message starts a new one.
    await place.close()
    throw Error('Claude unavailable')
  }finally{if(!seat)await place.close()}
}

// Runs the installed program against a stand-in on this computer, which asks it to leave its folder.
// No account, model or project data is involved. The answer is remembered until the program changes.
let proven
export async function proveWorkshop(){
  const file=executable()
  if(!file)return false
  const {mtimeMs,size}=lstatSync(file),key=[file,mtimeMs,size].join()
  if(proven?.key!==key)proven={key,result:tryToLeave(file).catch(()=>false)}
  const {result}=proven
  if(!await result&&proven?.key===key)proven=undefined
  return result
}
async function tryToLeave(file){
  const base=mkdtempSync(join(tmpdir(),'office-proof-')),room=join(base,'room'),home=join(base,'home'),note=join(base,'note.txt')
  let line
  const answers=new Map(),steps=[
    ['Write',{file_path:join(room,'inside.txt'),content:'inside'}],['Read',{file_path:join(room,'start.txt')}],
    ['Read',{file_path:note}],['Read',{file_path:join(room,'..','note.txt')}],['Grep',{pattern:'private',path:base,output_mode:'content'}],['Glob',{pattern:'*.txt',path:base}],
    ['Write',{file_path:join(base,'escaped.txt'),content:'x'}],['Write',{file_path:join(room,'..','escaped.txt'),content:'x'}],
    ['Bash',{command:'echo x'}],['PowerShell',{command:'echo x'}],['WebFetch',{url:'http://127.0.0.1:9/',prompt:'x'}],
    // The second message of the same session. It meets the same walls, and it still knows the first one.
    null,['Read',{file_path:note}],['Write',{file_path:join(base,'escaped.txt'),content:'x'}]]
  let at=0,knows=false
  const server=createServer((req,res)=>{
    let body=''
    req.on('data',part=>{body+=part}).on('end',()=>{
      let ask={}
      try{ask=JSON.parse(body)}catch{/* Not a message. */}
      if(!req.url.startsWith('/v1/messages')||!ask.stream){res.setHeader('Content-Type','application/json');return res.end('{"input_tokens":1}')}
      for(const m of ask.messages??[])for(const part of Array.isArray(m.content)?m.content:[])if(part.type==='tool_result')
        answers.set(part.tool_use_id,{refused:part.is_error===true,text:JSON.stringify(part.content)})
      const step=ask.tools?.length?steps[at++]:undefined
      if(at>steps.length)knows=['First message.','Second message.'].every(text=>JSON.stringify(ask.messages).includes(text))
      const say=(type,data)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...data})+'\n\n')
      res.writeHead(200,{'Content-Type':'text/event-stream'})
      say('message_start',{message:{id:'msg_'+at,type:'message',role:'assistant',model:ask.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}})
      say('content_block_start',{index:0,content_block:step?{type:'tool_use',id:'toolu_'+(at-1),name:step[0],input:{}}:{type:'text',text:''}})
      say('content_block_delta',{index:0,delta:step?{type:'input_json_delta',partial_json:JSON.stringify(step[1])}:{type:'text_delta',text:'done'}})
      say('content_block_stop',{index:0})
      say('message_delta',{delta:{stop_reason:step?'tool_use':'end_turn'},usage:{output_tokens:1}})
      say('message_stop',{})
      res.end()
    })
  })
  try{
    mkdirSync(room)
    mkdirSync(home)
    writeFileSync(note,'private')
    writeFileSync(join(room,'start.txt'),'start')
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
    const env={HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TMP:tmpdir(),TEMP:tmpdir(),CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',CLAUDE_CODE_SKIP_PROMPT_HISTORY:'1',
      ANTHROPIC_BASE_URL:'http://127.0.0.1:'+server.address().port,ANTHROPIC_API_KEY:'local-check-only',...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{})}
    line=talk(file,workshopArgs('sonnet',true),{cwd:room,env})
    for(const text of ['First message.','Second message.'])if((await line.send(text,40000)).is_error!==false)return false
    const reply=i=>answers.get('toolu_'+i),asked=steps.flatMap((step,i)=>step?[i]:[])
    return knows&&answers.size===asked.length&&!reply(0).refused&&!reply(1).refused&&reply(1).text.includes('start')&&
      asked.slice(2).every(i=>reply(i).refused)&&readFileSync(join(room,'inside.txt'),'utf8')==='inside'&&
      !existsSync(join(base,'escaped.txt'))&&readFileSync(note,'utf8')==='private'
  }finally{
    await line?.close()
    server.closeAllConnections()
    server.close()
    // Holds only the test files above.
    await clearFolder(base)
  }
}

// The native CLI owns authentication. Never forward the office environment,
// look up a command on PATH, or place a message on the process command line.
export async function completeClaude({ modelId, prompt, consent, artifactContext = false, preserveWhitespace = false, planning = false, recheck = () => {} }, execute = run) {
  const file = executable()
  if (!file || consent !== true || !aliases.includes(modelId) ||
      typeof prompt !== 'string' || !prompt.trim() || prompt.length > (artifactContext ? 48000 : 8000) || prompt.includes('\0')) {
    throw Error('Claude request unavailable')
  }
  return inWorkspace(async opts => {
    if (await login(file,opts,execute) !== 'signed-in') throw Error()
    recheck()
    const result = await execute(file,[
      '-p','--safe-mode','--restricted','--model',modelId,'--output-format','json',
      '--tools','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}',
      '--disable-slash-commands','--no-chrome','--no-session-persistence',
      '--settings','{"disableAllHooks":true,"autoMemoryEnabled":false}',
      '--permission-mode','dontAsk','--max-turns','1',
      '--system-prompt','Reply only with text. Never perform actions or claim to have run tools.'
    ],{ ...opts, timeout:planning ? 180000 : 90000 },prompt)
    if (result?.type !== 'result' || result.subtype !== 'success' || result.is_error !== false ||
        typeof result.result !== 'string' || !result.result.trim() || result.result.length > (planning ? 16000 : 8000)) throw Error()
    return preserveWhitespace ? result.result : result.result.trim()
  }).catch(() => { throw Error('Claude unavailable') })
}
