import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from '../packages/storage/open.mjs'
import {approvalDigest} from '../packages/approvals/gate.mjs'
import {preview,simulate} from '../packages/integrations/azure-devops/index.mjs'

const mapping={server:'http://ado.example.invalid:3080',version:'2022',apiVersion:'7.0',
  collection:'Demo',project:'Build Monitor',repo:'Api',projectId:'monitor'}
const work={operation:'create-work-item',type:'Task',title:'Check pipeline',revision:1,correlation:'T030'}
const pr={...work,operation:'create-pr',source:'feature/check',target:'refs/heads/Dev'}
function fixture(t,event=work){
  const db=openStore()
  t.after(()=>db.close())
  const terms=preview(mapping,event)
  db.exec("INSERT INTO companies VALUES ('c','Demo',1); INSERT INTO projects(id,company_id,brief,isolation_policy) VALUES ('monitor','c','demo','local')")
  db.prepare("INSERT INTO grants VALUES ('g','owner','monitor',?,?,?,'2030-01-01T00:00:00.000Z',1,NULL)")
    .run(terms.destination,terms.operation,approvalDigest(terms))
  const calls=[]
  const opts={db,actor:'owner',now:()=>0,grantId:'g',mapping,event,mock:req=>{calls.push(req);return {id:7,pullRequestId:8}}}
  return {calls,db,send:overrides=>simulate({...opts,...overrides})}
}
test('on-premises work item maps to JSON Patch and repeated events reuse the receipt',async t=>{
  const {calls,send}=fixture(t)
  assert.deepEqual(await send(),{status:'simulated',id:7})
  assert.deepEqual(await send(),{status:'duplicate',id:7})
  assert.equal(calls.length,1)
  assert.equal(calls[0].url,'http://ado.example.invalid:3080/Demo/Build%20Monitor/_apis/wit/workitems/$Task?api-version=7.0')
  assert.deepEqual(calls[0].body,[{op:'add',path:'/fields/System.Title',value:work.title}])
  await assert.rejects(send({event:{...work,title:'Changed'}}),/conflict/)
})
test('PR normalizes branches and rejects a changed destination, branch or grant',async t=>{
  const {send,calls}=fixture(t,pr)
  for(const patch of [{repo:'Other'},{project:'Other'},{collection:'Other'},{server:'https://other.invalid'}])
    await assert.rejects(send({mapping:{...mapping,...patch}}),/Approval/)
  for(const patch of [{actor:'other'},{grantId:'missing'},{event:{...pr,target:'main'}}])
    await assert.rejects(send(patch),/Approval/)
  assert.equal(calls.length,0)
  assert.equal((await send()).id,8)
  assert.deepEqual(calls[0].body,{title:pr.title,sourceRefName:'refs/heads/feature/check',targetRefName:'refs/heads/Dev'})
  assert.match(calls[0].url,/repositories\/Api\/pullrequests\?api-version=7.0$/)
})
test('invalid or incomplete mappings stop before approval',async t=>{
  const {send,calls,db}=fixture(t)
  for(const patch of [{version:'unknown'},{apiVersion:'7.1'},{repo:''},{project:'..'},{collection:'bad/path'},{server:'file:///tmp'}])
    await assert.rejects(send({mapping:{...mapping,...patch}}))
  assert.equal(db.prepare('SELECT consumed_at FROM grants').get().consumed_at,null)
  assert.equal(calls.length,0)
})
test('reserve before dispatch and reconcile a timeout without replay',async t=>{
  const {send,db,calls}=fixture(t)
  await assert.rejects(send({mock:async()=>{
    assert.equal(db.prepare('SELECT correlation FROM links').get().correlation,'T030')
    assert.equal((await send()).status,'reconcile')
    throw Error('timeout')
  }}),/timeout/)
  assert.equal((await send()).status,'reconcile')
  assert.equal(calls.length,0)
})

test('project revision change invalidates a previously authorized request',async t=>{
  const {db,send,calls}=fixture(t)
  db.exec('UPDATE projects SET revision=2')
  await assert.rejects(send(),/Stale project/)
  assert.equal(db.prepare('SELECT consumed_at FROM grants').get().consumed_at,null)
  assert.equal(calls.length,0)
})
test('changing repository with a fresh grant cannot duplicate a project work item',async t=>{
  const {db,send,calls}=fixture(t)
  await send()
  const next={...mapping,repo:'Api2'}
  const terms=preview(next,work)
  db.prepare("INSERT INTO grants VALUES ('g2','owner','monitor',?,?,?,'2030-01-01T00:00:00.000Z',1,NULL)")
    .run(terms.destination,terms.operation,approvalDigest(terms))
  assert.deepEqual(await send({mapping:next,grantId:'g2'}),{status:'duplicate',id:7})
  assert.equal(calls.length,1)
  assert.equal(db.prepare("SELECT consumed_at FROM grants WHERE id='g2'").get().consumed_at,null)
})
