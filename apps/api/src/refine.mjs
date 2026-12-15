import {team} from '../../../scripts/team.mjs'
import {json} from '../../../scripts/common.mjs'

// Compute the same local proposal on preview and on locked commit. Never
// change the identifiers, owners or status of existing work.
export function refine(data,id,check) {
  const project=data.projects.find(p=>p.id===id)
  check(project && id!=='company' && !project.archived,409)
  const original=data.tasks.filter(t=>t.project===id)
  const before=new Map(original.map(t=>[t.id,structuredClone(t)]))
  const staff=team()
  const routes=json('office/routing.json')
  const one=role=>{
    const matches=original.filter(t=>t.owner===role)
    return matches.length===1?matches[0]:undefined
  }
  const pending=t=>t?.status==='todo' && !!t.acceptance
  const earlier=(a,b)=>a && b && data.tasks.indexOf(a)<data.tasks.indexOf(b)
  const add=(anchor,owner,title,acceptance,parents,rationale,modelId='sonnet')=>{
    if(!staff.get(owner)?.active || original.some(t=>t.title===title))return
    const next=data.tasks.filter(t=>t.id.startsWith('T')).length+1
    const row={id:'T'+String(next).padStart(3,'0'),project:id,owner,title,acceptance,
      status:'todo',route:'claude-standard',modelId,rationale,after:parents.map(t=>t.id)}
    check(!data.tasks.some(t=>t.id===row.id),409)
    data.tasks.splice(anchor?data.tasks.indexOf(anchor):data.tasks.length,0,row)
    return row
  }
  const link=(task,dep)=>{
    if(pending(task)&&earlier(dep,task)&&!task.after.includes(dep.id))task.after.push(dep.id)
  }
  const arch=one('software-architect'), back=one('backend-developer'), front=one('frontend-developer')
  const ops=one('devops-engineer'), sec=one('security-engineer'), qa=one('qa-engineer')
  const body=t=>[t.title,t.acceptance].join(' ')
  if(pending(back)&&earlier(arch,back)){
    if(pending(front)&&staff.get(front.owner)?.active&&earlier(back,front)&&front.after.includes(back.id)&&
       !original.some(t=>/api contract|openapi/i.test(t.title))){
      const contract=add(back,'software-architect','Define the shared API contract',
        'Review endpoints, roles, errors and mock payloads with both developers. Publish no data.',[arch],
        'Enable parallel UI work against a versioned contract.')
      if(contract){
        link(back,contract)
        front.after=front.after.filter(x=>x!==back.id)
        link(front,contract)
        front.rationale='Use approved mocks in parallel with backend work. Verify live integration in the joint task.'
        const integration=add(data.tasks[data.tasks.indexOf(front)+1]??null,'frontend-developer',
          'Verify frontend and backend integration','Test live API calls, role restrictions and failure states in a disposable environment.',
          [front,back],'Keep integration checks mandatory before deployment.')
        check(integration,409)
        // Preserve every original UI criterion in the joint integration gate.
        integration.acceptance=front.acceptance
        front.acceptance='Verify responsive screens, role-based flows and component tests against agreed fixtures. All original UI criteria are checked in '+integration.id+'.'
        for(const t of original)if(t.after.includes(front.id))link(t,integration)
        link(ops,integration)
      }
    }
    if(!original.some(t=>t.owner==='database-engineer')&&/database|schema|migrations|sql server/i.test(body(back))){
      const db=add(back,'database-engineer','Prepare schema and reversible migrations',
        'Test schema, constraints, forward migration and recovery on disposable data.',[arch],
        'Isolate database changes and recovery from service implementation.')
      link(back,db)
    }
  }
  if(pending(ops)&&/deploy|iis|نشر/i.test(body(ops))){
    link(ops,back);link(ops,front)
    if(earlier(arch,ops)&&/\bCI\b|pipeline/i.test(body(ops))){
      const ci=add(ops,'devops-engineer','Prepare build and test pipeline',
        'Define repeatable backend and frontend builds, tests and versioned artifacts. No deployment.',[arch],
        'Build automation can start before staging deployment.')
      link(ops,ci)
    }
  }
  if(pending(sec)&&earlier(back,sec)&&earlier(front,sec)&&!original.some(t=>t.owner==='code-reviewer')){
    const review=add(sec,'code-reviewer','Review application changes independently',
      'Record defects and verify fixes against the contract and tests.',[back,front],
      'Separate code quality review from the security assessment.')
    link(sec,review)
  }
  if(pending(qa)){
    link(qa,back);link(qa,front);link(qa,ops);link(qa,sec)
    if(!original.some(t=>t.owner==='technical-writer')&&/documentation|guides|توثيق/i.test(body(qa))){
      const docs=add(qa,'technical-writer','Prepare operator and user guides',
        'Document setup, permissions, troubleshooting, deployment and rollback for QA verification.',
        [front,ops].filter(t=>earlier(t,qa)),'QA verifies the guides independently.','haiku')
      link(qa,docs)
    }
  }
  for(const t of original)if(pending(t)&&!t.modelId&&routes[t.route]?.model)t.modelId=routes[t.route].model
  return data.tasks.filter(t=>t.project===id&&JSON.stringify(t)!==JSON.stringify(before.get(t.id)))
    .map(t=>({task:t,previous:before.get(t.id)??null}))
}
