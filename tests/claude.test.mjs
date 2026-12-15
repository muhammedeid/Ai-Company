import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diagnoseClaude, checkClaudeLogin, claudeModel, completeClaude } from '../apps/api/src/claude.mjs'

test('Claude requires opt-in, subscription, valid alias and per-message consent', async t => {
  const root = mkdtempSync(join(tmpdir(),'office-fake-'))
  const file = join(root,process.platform === 'win32' ? 'claude.exe' : 'claude')
  writeFileSync(file,'not an executable')
  const env = { AI_COMPANY_CLAUDE_PATH:file, AI_COMPANY_ENABLE_CLAUDE:'1',
    ANTHROPIC_API_KEY:'unused', ANTHROPIC_BASE_URL:'unused', AI_COMPANY_TOKEN:'unused' }
  for (const [key,value] of Object.entries(env)) {
    const before = process.env[key]
    t.after(() => {
      if (before === undefined) delete process.env[key]
      else process.env[key] = before
    })
    process.env[key] = value
  }
  t.after(() => rmSync(root,{ recursive:true, force:true }))
  if (process.platform !== 'win32') {
    const { chmodSync } = await import('node:fs')
    const install = body => {
      writeFileSync(file,'#!/bin/sh\n'+body+'\n')
      chmodSync(file,0o700)
    }
    install('echo "2.1.247 (Claude Code)"')
    assert.deepEqual(await diagnoseClaude(),{version:'2.1.247',status:'update-required'})
    install(`case "$*" in
      --version) echo '2.1.300 (Claude Code)' ;;
      'auth status --safe-mode --restricted') echo 'unknown option' >&2; exit 1 ;;
      '--safe-mode --restricted auth status') echo '{"loggedIn":true,"authMethod":"claude.ai","email":"private"}' ;;
      *) exit 2 ;;
    esac`)
    assert.deepEqual(await diagnoseClaude(),{version:'2.1.300',status:'signed-in'})
    install(`echo '{"loggedIn":false}'; exit 1`)
    assert.equal(await checkClaudeLogin(),'signed-out')
    install('echo "unknown option" >&2; exit 1')
    assert.equal(await checkClaudeLogin(),'unsupported-options')
    install('echo private >&2; exit 2')
    assert.equal(await checkClaudeLogin(),'cli-error')
    install('echo "invalid"')
    assert.equal(await checkClaudeLogin(),'invalid-response')
  }
  const a = { active:true, route:'claude-standard', modelId:'' }
  const input = { prompt:'--model other & echo hello', modelId:'sonnet', consent:true }
  const calls = []
  const fake = async (path,args,opts,stdin) => {
    calls.push({path,args,opts,stdin,files:readdirSync(opts.cwd)})
    if (args[0] === 'auth') return { loggedIn:true, authMethod:'claude.ai' }
    return { type:'result', subtype:'success', is_error:false, result:' Mock answer ' }
  }
  delete process.env.AI_COMPANY_ENABLE_CLAUDE
  assert.equal(await checkClaudeLogin(fake),'disabled')
  assert.equal(claudeModel(a),null)
  await assert.rejects(completeClaude(input,fake))
  process.env.AI_COMPANY_ENABLE_CLAUDE = '1'
  process.env.AI_COMPANY_CLAUDE_PATH = 'claude'
  await assert.rejects(completeClaude(input,fake))
  assert.equal(await checkClaudeLogin(fake),'missing')
  process.env.AI_COMPANY_CLAUDE_PATH = file
  for(const [auth,status] of [
    [{loggedIn:false},'signed-out'],[{loggedIn:true,authMethod:'api_key'},'other-auth'],
    [{loggedIn:true,authMethod:'claude.ai',email:'ignored'},'signed-in'],[{},'invalid-response']
  ]) {
    const checks=[]
    assert.equal(await checkClaudeLogin(async (_,args,opts,stdin)=>{
      checks.push({args,stdin,cwd:opts.cwd})
      return auth
    }),status)
    assert.equal(checks.length,1)
    assert.deepEqual(checks[0].args,['auth','status','--safe-mode','--restricted'])
    assert.equal(checks[0].stdin,'')
    assert.equal(existsSync(checks[0].cwd),false)
  }
  assert.equal(await checkClaudeLogin(async()=>{throw Error('do not expose')}),'unavailable')
  assert.equal(claudeModel(a),'sonnet')
  assert.equal(claudeModel({ ...a, route:'claude-opus' }),'opus')
  assert.equal(claudeModel({ ...a, modelId:'haiku' }),'haiku')
  assert.equal(claudeModel({ ...a, route:'google-fast' }),null)
  assert.equal(claudeModel({ ...a, active:false }),null)
  assert.equal(claudeModel({ ...a, modelId:'custom' }),null)
  for (const override of [{ consent:false }, { modelId:'other' }, { prompt:'x'.repeat(8001) }]) {
    await assert.rejects(completeClaude({ ...input, ...override },fake))
  }
  assert.equal(calls.length,0)
  await assert.rejects(completeClaude(input,async (_file,args) => {
    calls.push(args)
    return { loggedIn:true, authMethod:'api_key' }
  }))
  assert.equal(calls.length,1)
  await assert.rejects(completeClaude({ ...input, recheck() { throw Error() } },fake))
  assert.equal(calls.length,2)
  assert.equal(await completeClaude(input,fake),'Mock answer')
  assert.equal(calls.length,4)
  assert.equal(calls[2].stdin,'')
  const { path,args,opts,stdin,files } = calls[3]
  assert.equal(path,file)
  assert.equal(stdin,input.prompt)
  assert.ok(!args.join(' ').includes(input.prompt))
  assert.equal(args[args.indexOf('--tools')+1],'')
  for (const flag of ['--restricted','--strict-mcp-config','--no-session-persistence','--disable-slash-commands']) {
    assert.ok(args.includes(flag))
  }
  assert.equal(opts.shell,false)
  assert.ok(opts.timeout > 0 && opts.timeout <= 90000 && opts.maxBuffer <= 65536)
  for (const key of Object.keys(env)) assert.equal(opts.env[key],undefined)
  assert.deepEqual(files,[])
  assert.equal(existsSync(opts.cwd),false)
  await assert.rejects(completeClaude(input,async (...args) => ({
    ...await fake(...args), result:'x'.repeat(8001)
  })))
})
