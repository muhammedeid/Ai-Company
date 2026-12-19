// Run only inside the worker test's disposable workspace.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=process.cwd()
assert.equal(process.env.AI_COMPANY_CLAUDE_PATH,join(root,process.platform==='win32'?'claude.exe':'claude'))
const {buildApi}=await import(pathToFileURL(join(root,'apps/api/src/server.mjs')).href)
const token=randomBytes(32).toString('hex')
const api=buildApi({token,executeClaude:async(_,args)=>{
  if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
  writeFileSync(join(root,'mock-dispatched'),'T001',{flag:'wx'})
  // Simulate abrupt host loss after dispatch and before any provider response.
  process.exit(71)
}})
const post=(route,payload)=>api.inject({
  method:'POST',url:'/v1/worker/monitor/'+route,payload,
  headers:{host:'127.0.0.1:4317',authorization:'Bearer '+token}
})
const preview=await post('preview',{
  model:'smart',shared:false,opus:false,claudeLimit:1,callLimit:1,reuse:false,drafts:false,limit:1
})
assert.equal(preview.statusCode,200)
const {queue,ticket}=preview.json()
assert.deepEqual(queue.map(row=>[row.id,row.provider]),[['T001','sonnet']])
assert.equal((await post('start',{ticket,consent:true})).statusCode,202)
setTimeout(()=>{throw Error('Mock dispatch never reached')},10000)
