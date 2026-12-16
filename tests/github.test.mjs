import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from '../packages/storage/open.mjs'
import {approvalDigest} from '../packages/approvals/gate.mjs'
import {mockRepository,preview,simulate} from '../packages/integrations/github/index.mjs'

const issue = {actor:'owner',projectId:'demo',repositoryId:'mock-repo-1',kind:'issue',title:'Demo',correlation:'event-1',revision:1}
const pr = {...issue,kind:'pr',head:'feature/demo',base:'main',headSha:'a'.repeat(40),baseSha:'b'.repeat(40)}
function fixture(t,input=issue) {
  const db = openStore()
  t.after(()=>db.close())
  db.exec("INSERT INTO companies VALUES ('c','Demo',1); INSERT INTO projects(id,company_id,brief,isolation_policy) VALUES ('demo','c','Example','local')")
  const terms = preview(input)
  db.prepare("INSERT INTO grants(id,actor,project_id,destination,operation,digest,expiry,policy_revision) VALUES ('g','owner','demo',?,?,?,'2030-01-01T00:00:00.000Z',1)")
    .run(terms.destination,terms.operation,approvalDigest(terms))
  const transport = mockRepository(input.repositoryId,{main:pr.baseSha,[pr.head]:pr.headSha})
  const send = (data=input,options={})=>simulate(db,data,{transport,grantId:'g',now:()=>1,...options})
  return {db,send,transport}
}

test('GitHub previews require synthetic repository IDs and valid branch metadata',()=>{
  assert.equal(preview(pr).operation,'create-pr')
  assert.equal(preview(issue).operation,'create-work-item')
  for(const patch of [{head:'refs/heads/x'},{head:'bad..ref'},{base:pr.head},{repositoryId:'real/repo'},{headSha:'stale'}])
    assert.throws(()=>preview({...pr,...patch}))
})

test('wrong repository, content changes and absent approvals block creation',t=>{
  const {db,send,transport}=fixture(t)
  const repositoryId='mock-repo-2'
  assert.throws(()=>send({...issue,repositoryId}),/Wrong repository/)
  assert.throws(()=>send({...issue,repositoryId},{transport:mockRepository(repositoryId)}),/Approval/)
  assert.throws(()=>send({...issue,title:'Changed'}),/Approval/)
  assert.throws(()=>send(issue,{grantId:undefined}),/Approval/)
  assert.equal(transport.count(),0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM links').get().n,0)
})

test('duplicate event returns existing issue with one consumed grant',t=>{
  const {send,transport,db}=fixture(t)
  assert.equal(send(),'mock-repo-1#1')
  assert.equal(send(),'mock-repo-1#1')
  assert.equal(transport.count(),1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n,1)
  assert.throws(()=>send({...issue,title:'Changed'}),/Correlation conflict/)
})

test('stale base, head and project prevent PR creation',t=>{
  const {send,transport,db}=fixture(t,pr)
  for (const name of [pr.head,pr.base]) {
    const previous=transport.refs.get(name)
    transport.refs.delete(name)
    assert.throws(()=>send(),/Stale branch/)
    transport.refs.set(name,previous)
  }
  db.exec('UPDATE projects SET revision=2')
  assert.throws(()=>send(),/Stale project/)
  assert.equal(transport.count(),0)
  assert.equal(db.prepare('SELECT consumed_at FROM grants').get().consumed_at,null)
})

test('timeout after PR creation leaves durable correlation for read-only reconciliation',t=>{
  const {db,send,transport}=fixture(t,pr)
  assert.throws(()=>send(pr,{timeoutAfterCreate:true}),/timeout/)
  const ref=()=>db.prepare('SELECT remote_ref FROM links').get().remote_ref
  assert.match(ref(),/^pending:/)
  assert.throws(()=>send(pr,{transport:mockRepository(pr.repositoryId)}),/Unresolved/)
  assert.equal(send(pr,{grantId:undefined}),'mock-repo-1#1')
  assert.equal(ref(),'mock-repo-1#1')
  assert.equal(transport.count(),1)
})
