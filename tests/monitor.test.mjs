import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { path } from '../scripts/common.mjs'

test('review a saved monitor plan and start its manually claimed analyst exactly once',async t=>{
  const root=mkdtempSync(path('monitor-'))
  const env={...process.env}
  let api
  t.after(async()=>{
    process.env=env
    try{await api?.close()}finally{rmSync(root,{recursive:true,force:true})}
  })
  for(const file of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills']){
    cpSync(path(file),join(root,file),{recursive:true})
  }
  mkdirSync(join(root,'office/board'))
  const id='build-monitor'
  const roles=['business-analyst','software-architect','ui-ux-designer','backend-developer','frontend-developer','devops-engineer','security-engineer','qa-engineer']
  const titles=['SRS','Architecture','Mockups','Backend database and Telegram','React UI','Deploy to IIS and build CI','Security review','QA and documentation']
  const deps=[[],[19],[19],[20],[21,22],[22],[22,23,24],[23,24,25]]
  const seed=Array.from({length:18},(_,i)=>({id:'T'+String(i+1).padStart(3,'0'),project:'other',owner:'qa-engineer',title:'Existing task',status:'todo',after:[]}))
  const tasks=roles.map((owner,i)=>({id:'T0'+(19+i),project:id,title:titles[i],owner,after:deps[i].map(n=>'T0'+n),
    status:i?'todo':'doing',acceptance:'Verify '+titles[i],rationale:'Review evidence',route:i===4?'google-fast':'claude-standard',modelId:i===4?'':'sonnet'}))
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id,brief:'Build a dashboard'},{id:'other',brief:'Unrelated'}],tasks:[...seed,...tasks]}))
  const file=join(root,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(file,'')
  process.env.AI_COMPANY_CLAUDE_PATH=file
  process.env.AI_COMPANY_ENABLE_CLAUDE='1'
  let calls=0
  const token=randomBytes(32).toString('hex')
  const {buildApi}=await import(pathToFileURL(join(root,'apps/api/src/server.mjs')).href)
  api=buildApi({token,executeClaude:async(_,args)=>{
    if(args[0]==='auth')return {loggedIn:true,authMethod:'claude.ai'}
    calls++
    return {type:'result',subtype:'success',is_error:false,result:'Which users should receive alerts?'}
  }})
  const headers={host:'127.0.0.1:4317',authorization:'Bearer '+token}
  const get=url=>api.inject({method:'GET',url,headers})
  const post=(url,payload,tag)=>api.inject({method:'POST',url,payload,headers:tag?{...headers,'if-match':tag}:headers})
  const review='/v1/workspace/'+id+'/review'
  const original=await get('/v1/board')
  const preview=await post(review,{approval:''})
  assert.equal(preview.statusCode,200)
  const approval=preview.json().revision
  assert.equal((await get('/v1/board')).headers.etag,original.headers.etag)
  assert.equal((await post(review,{approval:'wrong'},original.headers.etag)).statusCode,412)
  assert.equal((await post(review,{approval},original.headers.etag)).statusCode,200)
  assert.equal((await post(review,{approval},original.headers.etag)).statusCode,412)
  const rows=(await get('/v1/board')).json().tasks
  assert.deepEqual(rows.slice(0,18),seed)
  const find=n=>rows.find(r=>r.id===n)
  assert.deepEqual(find('T019'),tasks[0])
  assert.ok(find('T023').modelId)
  assert.ok(!find('T023').after.includes('T022'))
  assert.ok(find('T024').after.includes('T023'))
  const integrated=rows.find(r=>r.title.includes('Verify frontend'))
  assert.equal(integrated.acceptance,tasks[4].acceptance)
  assert.ok(find('T023').acceptance.includes(integrated.id))
  assert.equal((await get('/v1/rooms/T023')).json().start.blocked.includes('T022'),false)
  assert.ok(integrated.after.includes('T022')&&integrated.after.includes('T023'))
  assert.ok(find('T024').after.includes(integrated.id))
  for(const owner of ['database-engineer','code-reviewer','technical-writer'])assert.ok(rows.some(r=>r.project===id&&r.owner===owner))
  assert.deepEqual((await post(review,{approval:''})).json().changes,[])
  const blocked=(await get('/v1/rooms/T020')).json()
  assert.equal(blocked.start.reason,'dependencies')
  const url='/v1/rooms/T019'
  const state=(await get(url)).json()
  assert.equal(state.start.reason,'ready')
  assert.equal(state.started,undefined)
  const start={revision:state.revision,kind:'start',target:'business-analyst',text:'Draft SRS',provider:'sonnet',consent:false,reference:''}
  assert.equal((await post('/v1/rooms/T020/preview',{...start,revision:blocked.revision,target:'software-architect'})).statusCode,409)
  assert.equal((await post(url+'/preview',start)).statusCode,200)
  assert.equal(calls,0)
  const answer=await post(url,{...start,consent:true})
  assert.equal(answer.statusCode,200)
  assert.equal(answer.json().started.provider,'sonnet')
  assert.equal(answer.json().start.reason,'answered')
  assert.equal(find('T019').status,'doing')
  const expectedRows=rows.map(row=>row.id==='T019'
    ? {...row,status:'waiting',reason:'Review saved kickoff reply'} : row)
  assert.deepEqual((await get('/v1/board')).json().tasks,expectedRows)
  assert.equal((await post(url,{...start,consent:true})).statusCode,412)
  assert.equal(calls,1)
})
