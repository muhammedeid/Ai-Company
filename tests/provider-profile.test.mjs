import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {saveProfile,launchArgs,profileFromFlags} from '../scripts/provider-profile.mjs'
import {providerChecks} from '../scripts/provider-checks.mjs'

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'office-profile-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return root
}

test('portable profile uses explicit provider choices and preserves host paths',t=>{
  const root=fixture(t)
  const flags=['--claude','--agy=gemini-4-hydrogen-medium']
  saveProfile(root,flags)
  assert.throws(()=>saveProfile(root,['--instinct']),{code:'EEXIST'})
  const env={AI_COMPANY_ENABLE_INSTINCT:'1',AI_COMPANY_AGY_PATH:'fixture'}
  for(const action of ['--start','--check']){
    assert.deepEqual(launchArgs(root,['--profile',action],env),[action,...flags])
  }
  assert.equal(env.AI_COMPANY_ENABLE_INSTINCT,'0')
  assert.equal(env.AI_COMPANY_AGY_PATH,'fixture')
  assert.deepEqual(JSON.parse(readFileSync(join(root,'.local/providers.json'),'utf8')),
    {version:1,claude:true,instinct:false,agy:'gemini-4-hydrogen-medium'})
})

test('profile rejects mixed options, unexpected fields and malformed files without disclosing input',t=>{
  const root=fixture(t)
  const env={AI_COMPANY_ENABLE_AGY:'1'}
  const args=['--profile','--start']
  assert.throws(()=>launchArgs(root,args,env))
  saveProfile(root,['--instinct'])
  for(const flag of ['--claude','--agy=x','--profile','--setup']){
    assert.throws(()=>launchArgs(root,[...args,flag],env))
  }
  for(const flags of [['--agy='],['--agy=../foo'],['--agy=a','--agy=b'],['--instinct','--instinct'],['--key=fixture'],['--start']]){
    assert.throws(()=>profileFromFlags(flags))
  }
  const profile=profileFromFlags([])
  for(const bad of ['fixture',JSON.stringify({...profile,key:'fixture'}),JSON.stringify({...profile,claude:'yes'}),JSON.stringify({...profile,version:2})]){
    writeFileSync(join(root,'.local/providers.json'),bad)
    assert.throws(()=>launchArgs(root,args,env),/^Error: Invalid Office provider profile/)
  }
  assert.deepEqual(env,{AI_COMPANY_ENABLE_AGY:'1'})
})

test('disabled adapters are not probed in profile mode and legacy checks remain available',async()=>{
  let calls=0
  const checks=[['Claude',false,()=>{calls++;return 'unknown'}],['Instinct',true,()=>{calls++;return 'selectable'}]]
  assert.equal((await providerChecks([],checks,true))[0].status,'disabled')
  assert.equal(calls,1)
  await providerChecks([],checks)
  assert.equal(calls,3)
  assert.deepEqual(launchArgs('', ['--claude','--start'],{}),['--claude','--start'])
})
