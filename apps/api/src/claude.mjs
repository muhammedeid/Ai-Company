import { execFile } from 'node:child_process'
import { lstatSync, mkdtempSync, rmdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'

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
