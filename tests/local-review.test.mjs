import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {path} from '../scripts/common.mjs'

test('local frontend revision rejects tampering, preserves attempts and requires fresh review',async t=>{
  const root=mkdtempSync(path('review-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const f of ['apps/api/src','scripts','office/company.json','office/templates','office/routing.json','office/agents','office/skills'])
    cpSync(path(f),join(root,f),{recursive:true})
  const load=f=>import(pathToFileURL(join(root,f)).href)
  const {saveFiles,readOutput}=await load('apps/api/src/artifacts.mjs')
  const {fingerprint}=await load('apps/api/src/sql-evidence.mjs')
  const {localReview}=await load('scripts/local-review.mjs')
  const {board,initializeWorkspace}=await load('scripts/workflow.mjs')
  const hash=s=>createHash('sha256').update(s).digest('hex')
  const owner='frontend-developer',id='T001',project='monitor'
  const original='export default 1',edited='export default 2'
  const entry={id,owner,extensionAttempts:2,votes:[{role:'qa-engineer'}],signature:'old',
    ...saveFiles(project,id,[{path:'index.js',content:original}])}
  mkdirSync(join(root,'office/board'),{recursive:true})
  writeFileSync(join(root,'office/board/tasks.json'),JSON.stringify({version:1,projects:[{id:project,brief:'Demo'}],
    tasks:[{id,owner,project,title:'Frontend',status:'waiting',after:[],reason:'Review '+entry.folder}]}))
  initializeWorkspace()
  const journal=join(root,'office/memory/private/worker-monitor.json')
  writeFileSync(journal,JSON.stringify({state:'complete',queue:[],items:[entry],calls:1}))
  const pack=join(root,'.local','demo')
  mkdirSync(join(pack,'candidate'),{recursive:true})
  const file=join(pack,'candidate/index.js')
  const digest=hash(JSON.stringify([['index.js',hash(edited)]]))
  const rev=fingerprint(entry).slice(0,16)
  writeFileSync(join(pack,'evidence.json'),JSON.stringify({task:id,sourceRevision:rev,candidateId:digest,
    files:[{path:'index.js',before:hash(original),after:hash(edited)}],chrome:{rev,candidate:{checks:1,failed:[]}}}))
  const run=mode=>localReview(project,id,'demo',digest,mode)
  writeFileSync(file,'modified')
  assert.throws(()=>run('apply'),/Candidate changed/)
  writeFileSync(file,edited)
  assert.deepEqual(run('preview').changed,['index.js'])
  assert.equal(board().tasks[0].reason,'Review '+entry.folder)
  const result=run('apply')
  const state=JSON.parse(readFileSync(journal,'utf8')),next=state.items[0]
  assert.equal(next.extensionAttempts,2)
  assert.equal(state.calls,1)
  assert.equal(board().tasks[0].status,'waiting')
  assert.equal(board().tasks[0].reason,'Review '+result.folder)
  assert.deepEqual(next.votes,[])
  assert.equal(next.signature,'')
  assert.equal(readOutput(project,entry,0),original)
  assert.equal(readOutput(project,next,0),edited)
  assert.throws(()=>run('apply'),/Stale review/)
})

test('QA supplements bind the report and reject changed source, skipped tests and missing files',async t=>{
  const {inspectRevision}=await import('../scripts/local-review.mjs')
  const {fingerprint}=await import('../apps/api/src/sql-evidence.mjs')
  const folder=mkdtempSync(path('qa-test-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const hash=s=>createHash('sha256').update(s).digest('hex')
  const entry={id:'T001',folder:'original',files:[{path:'index.js',hash:hash('source')}]}
  const original=new Map([['index.js','source']])
  const revision=fingerprint(entry),sourceRevision=revision.slice(0,16)
  function verify({source='source',status='passed',omit=false,tamper=false,full=false,wrong=false}={}){
    const raw=JSON.stringify({success:true,testResults:[{assertionResults:[{title:'A',status}]}]})
    const reportHash=hash(raw)
    writeFileSync(join(folder,'report.json'),raw+(tamper?' ':''))
    const prefix=wrong?'wrong':reportHash.slice(0,16)
    const note='Source revision prefix '+sourceRevision+'\nVitest report prefix '+prefix+(full?'\n'+reportHash:'')
    const items=[['index.js',source],['frontend/src/Chart.test.jsx','test()'],['frontend/src/fixtures/chart.json','{}'],['docs/component-results.md',note]]
    if(omit)items.shift()
    const files=items.map(([name,content])=>{
      const file=join(folder,'candidate',name)
      mkdirSync(join(file,'..'),{recursive:true})
      writeFileSync(file,content)
      return {path:name,after:hash(content),before:name==='index.js'?hash('source'):null}
    })
    const candidateId=hash(JSON.stringify([files.map(f=>[f.path,f.after]),revision,reportHash,1,2]))
    writeFileSync(join(folder,'evidence.json'),JSON.stringify({kind:'component-evidence',sourceRevision,task:entry.id,
      files,candidateId,qa:{revision,reportHash,passed:1},chrome:{rev:sourceRevision,candidate:{checks:2,failed:[]}}}))
    return inspectRevision(folder,candidateId,entry,original)
  }
  assert.equal(verify().componentTests,1)
  assert.throws(()=>verify({full:true}),/Invalid frontend change/)
  assert.throws(()=>verify({wrong:true}),/Unlinked QA note/)
  assert.throws(()=>verify({source:'changed'}),/Invalid frontend change/)
  assert.throws(()=>verify({status:'skipped'}),/Invalid QA results/)
  assert.throws(()=>verify({tamper:true}),/QA report mismatch/)
  assert.throws(()=>verify({omit:true}),/File count changed/)
})
