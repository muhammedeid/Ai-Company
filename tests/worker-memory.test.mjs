import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {path} from '../scripts/common.mjs'

async function fixture(t){
  const root=mkdtempSync(path('worker-memory-'))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const p of ['apps/api/src','scripts','packages/memory','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])
    cpSync(path(p),join(root,p),{recursive:true})
  mkdirSync(join(root,'office/board'))
  const task={id:'T001',project:'monitor',owner:'backend-developer',title:'Define API',status:'todo',
    after:[],route:'claude-standard',modelId:'sonnet',acceptance:'Check fields',rationale:'Test'}
  const data={version:1,projects:[{id:'monitor',brief:'Build status'}],tasks:[task]}
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify(data))
  const load=file=>import(pathToFileURL(join(root,file)).href)
  const {initializeWorkspace}=await load('scripts/workflow.mjs')
  initializeWorkspace()
  const cli=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(cli,'fixture')
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  process.env.AI_COMPANY_CLAUDE_PATH=cli
  const token=randomBytes(32).toString('hex')
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const prompts=[]
  const executeClaude=async (_,args,opts,input)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    prompts.push(input)
    const reply=prompts.length===1?{summary:'Service',files:[{path:'api.md',content:'Build endpoint'}]}:
      {verdict:'approve',finding:'Checked fields'}
    return {type:'result',subtype:'success',is_error:false,result:JSON.stringify(reply)}
  }
  const {buildApi}=await load('apps/api/src/server.mjs')
  api=buildApi({token,executeClaude})
  const request=(route='',payload)=>api.inject({method:payload?'POST':'GET',url:'/v1/worker/monitor'+route,headers,payload})
  const save=rows=>writeFileSync(join(root,'office/memory/private/context-monitor.json'),JSON.stringify(rows))
  async function preview(review=false){
    const payload=review?{model:'review',focus:task.id,rework:false,claudeLimit:2}:
      {model:'planned',limit:1,drafts:false,reuse:false}
    const res=await request('/preview',payload)
    assert.equal(res.statusCode,200)
    assert.equal(res.json().queue.length,review?2:1)
    return res.json().ticket
  }
  async function start(ticket,expected=202){
    const res=await request('/start',{ticket,consent:true})
    assert.equal(res.statusCode,expected)
    if(expected!==202)return
    for(let i=0;i<200;i++){
      const state=(await request()).json()
      if(!state.occupied){
        assert.equal(state.state,'complete',state.error)
        return
      }
      await delay(30)
    }
    assert.fail('Worker did not settle')
  }
  return {save,preview,start,prompts}
}

test('approved memory follows the project, task, acting role and consent revision',async t=>{
  const {save,preview,start,prompts}=await fixture(t)
  const correction={source:'decision-01',approvedBy:'owner',approvedOn:'2020-01-01',expiresOn:'2099-01-01',deleteApproval:'pending'}
  const note=(id,summary,fields={})=>({id,summary,project:'monitor',priority:1,approved:true,correction,scope:'project',...fields})
  const author={scope:'employee',role:'backend-developer'}
  const rows=[
    note('P1','SharedDecisionV1'),
    note('E1','AuthorOnly',author),
    note('T1','CurrentTaskOnly',{...author,scope:'task',task:'T001'}),
    note('E2','ReviewerOnly',{scope:'employee',role:'code-reviewer'}),
    note('E3','QualityOnly',{scope:'employee',role:'qa-engineer'}),
    note('T2','HiddenTask',{...author,scope:'task',task:'T002'}),
    note('P2','HiddenProject',{project:'elsewhere'}),
    note('P3','HiddenExpired',{correction:{...correction,expiresOn:'2020-01-02'}}),
    note('P4','HiddenUnapproved',{approved:false})
  ]
  save(rows)
  const stale=await preview()
  rows[0].summary='SharedDecisionV2'
  save(rows)
  await start(stale,412)
  assert.equal(prompts.length,0)
  await start(await preview())
  assert.equal(prompts.length,1)
  assert.match(prompts[0],/AuthorOnly/)
  assert.match(prompts[0],/CurrentTaskOnly/)
  assert.doesNotMatch(prompts[0],/ReviewerOnly|QualityOnly/)
  const staleReview=await preview(true)
  rows[3].summary='RevisedReviewerOnly'
  save(rows)
  await start(staleReview,412)
  assert.equal(prompts.length,1)
  await start(await preview(true))
  assert.equal(prompts.length,3)
  for(const input of prompts){
    assert.match(input,/SharedDecisionV2/)
    assert.doesNotMatch(input,/SharedDecisionV1|HiddenTask|HiddenProject|HiddenExpired|HiddenUnapproved/)
  }
  for(const input of prompts.slice(1))assert.doesNotMatch(input,/AuthorOnly|CurrentTaskOnly/)
  assert.match(prompts[1],/RevisedReviewerOnly/)
  assert.doesNotMatch(prompts[1],/QualityOnly/)
  assert.match(prompts[2],/QualityOnly/)
  assert.doesNotMatch(prompts[2],/ReviewerOnly/)
})
