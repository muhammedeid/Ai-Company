import test from 'node:test'
import assert from 'node:assert/strict'
import { addPipelineWork, finishPipelinePlan } from '../apps/api/src/pipeline-plan.mjs'

function verify(addPipelineWork,finishPipelinePlan,check) {
  function preview(brief,lang='ar',mixed=false) {
    const tasks = [{owner:'business-analyst',after:[]}]
    const say = (en,ar)=>lang==='ar'?ar:en
    const subject = Array.from(brief).slice(0,55).join('')
    function add(owner,title,acceptance,reason,after=[0]) {
      tasks.push({owner,title:title+' · '+subject,acceptance,reason,after})
    }
    if(mixed) add('backend-developer','API','test','contract')
    const state=addPipelineWork({brief,ops:/pipeline|devops|deploy|iis|نشر/i.test(brief),tasks,say,add,subject})
    if (!state.delivery) return null
    const work=tasks.slice(1).map((_,i)=>i+1)
    add('qa-engineer','QA','test','verify',work)
    add('code-reviewer','Review','review','independent',[tasks.length-1])
    return finishPipelinePlan(state,tasks,work,say)
  }
  const brief='جهز Pipeline على Azure DevOps لبناء تطبيق .NET واختباره وتجهيز خطة نشر على IIS مع خطوات الرجوع.'
  const plan=preview(brief)
  const t=plan.tasks
  check(t.length===5,'five tasks')
  check(t[1].title.includes('Azure DevOps')&&t[1].title.includes('.NET'),'platform')
  check(t[2].title.includes('IIS')&&t[2].title.includes('الرجوع'),'recovery')
  check(t[2].after.join()==='1','build before rollback')
  check(t[3].after.join()==='1,2','QA inputs')
  check(t[4].after.join()==='1,2,3','review inputs')
  check(t[3].owner!==t[4].owner,'separate roles')
  check(plan.questions[1].includes('الرجوع'),'release questions')
  check(preview('GitHub Actions pipeline','en').tasks.length===4,'build only')
  check(preview('Deploy to IIS with rollback','en').tasks[2].title.includes('rollback'),'English')
  check(preview('React dashboard')===null,'fallback')
  check(preview('API and CI/CD','en',true).tasks[2].after.join()==='0,1','mixed')
  return preview
}

test('Pipeline scope and dependencies',()=>verify(addPipelineWork,finishPipelinePlan,assert.ok))

test('Office integration when connected',async t=>{
  const planner=await import('../apps/api/src/planner.mjs')
  if(!planner.offline) return t.skip('Planner integration pending')
  const {tasks}=planner.offline({brief:'جهز Pipeline على Azure DevOps لبناء تطبيق .NET واختباره وتجهيز خطة نشر على IIS مع خطوات الرجوع.',lang:'ar'})
  assert.deepEqual(tasks.map(t=>t.owner),['business-analyst','devops-engineer','devops-engineer','qa-engineer','code-reviewer'])
  assert.deepEqual(tasks.at(-1).after,[1,2,3])
  assert.match(tasks[2].title,/IIS/)
})

test('Azure DevOps Server alone does not request a backend',async t=>{
  const {offline}=await import('../apps/api/src/planner.mjs')
  if(!offline) return t.skip('Planner integration pending')
  for(const prefix of ['', 'API and ']){
    const plan=offline({brief:prefix+'Azure DevOps Server pipeline for .NET to IIS',lang:'en'})
    assert.equal(plan.tasks.some(row=>row.owner==='backend-developer'),Boolean(prefix))
  }
})

test('Mixed pipeline waits for database and security',async t=>{
  const {offline}=await import('../apps/api/src/planner.mjs')
  if(!offline) return t.skip('Planner integration pending')
  const {tasks}=offline({brief:'Azure DevOps pipeline for .NET on IIS with SQL database and security',lang:'en'})
  const build=tasks.find(row=>row.owner==='devops-engineer')
  for(const role of ['database-engineer','security-engineer']){
    assert.ok(build.after.includes(tasks.findIndex(row=>row.owner===role)))
  }
})
