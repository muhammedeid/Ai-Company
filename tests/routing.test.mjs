import test from 'node:test'
import assert from 'node:assert/strict'
import { classify,decide,servicesIn,topicsIn,without } from '../apps/api/src/routing.mjs'

test('smart routing keeps explicitly private routine tasks off shared providers',()=>{
  const options={shared:true,antigravity:true,claudeLimit:1}
  const models=['instinct','agy:demo','sonnet']
  for(const acceptance of ['Confidential notes','Private brief','Internal-only','PII','معلومات سرية','بيانات العملاء']){
    const task={owner:'technical-writer',title:'Write docs',acceptance}
    assert.deepEqual(decide(task,models,options,0),{tier:'sensitive',provider:'sonnet',hold:''})
    assert.equal(decide(task,['instinct'],options,0).hold,'provider')
    assert.equal(decide(task,models,options,1).hold,'budget')
    assert.equal(decide({...task,owner:'cto'},models,options,0).tier,'critical')
  }
  assert.equal(decide({owner:'qa-engineer',title:'Synthetic fixtures'},models,{...options,antigravity:false},0).provider,'instinct')
})

test('routing prioritizes risk over job title and never escalates without opt-in',()=>{
  const models=['sonnet','opus','haiku','instinct']
  const policy={shared:true,opus:false,claudeLimit:2}
  for(const [owner,title,acceptance,tier] of [
    ['software-architect','Draft API','','critical'],
    ['qa-engineer','Unit tests','Verify RBAC','critical'],
    ['technical-writer','توثيق صلاحيات المستخدم','','critical'],
    ['backend-developer','Implement alerts','Support rollback','sensitive'],
    ['devops-engineer','Set up CI','','sensitive'],
    ['business-analyst','Explore feature','','planning']
  ]){
    const task={owner,title,acceptance}
    assert.deepEqual(decide(task,models,policy,0),{provider:'sonnet',tier,hold:''})
    assert.equal(decide(task,models,{...policy,opus:true},0).provider,tier==='critical'?'opus':'sonnet')
    assert.equal(decide(task,['instinct'],policy,0).hold,'provider')
    assert.equal(decide(task,models,policy,2).hold,'budget')
  }
})

test('the name of a service is a topic only as a whole name, and the same word alone still counts',()=>{
  const list='آخر deploy: لـcheckout-api نجح، Auth-Service رجع، billing-worker. Then payments-db'
  assert.deepEqual(servicesIn(list),['checkout-api','auth-service','billing-worker','payments-db'])
  // An address, a file, a path, a package or a longer name is no service of a list.
  for(const text of ['checkout','check-out','https://auth-service.example.com/login','auth-service.js','src/auth-service','@acme/auth-service','auth-service-token','auth-service/login','src\\auth-service','auth-service:8080','payments api'])assert.deepEqual(servicesIn(text),[],text)
  assert.equal(without('Pay in the checkout. See checkout-api',['checkout-api']).trim(),'Pay in the checkout. See')
  assert.equal(without('See checkout-api',['checkout']),'See checkout-api')
  assert.equal(without('See checkout-api',undefined),'See checkout-api')
  const task=(title,topics)=>({owner:'frontend-developer',title,acceptance:'Works',topics})
  assert.equal(classify(task('List with payments-api')),'sensitive')
  assert.equal(classify(task('List with payments-api',['payments-api'])),'implementation')
  assert.equal(classify(task('List with payments-api and card payments',['payments-api'])),'sensitive')
})

test('a word that the owner calls a topic stops counting, and protected words never do',()=>{
  const task=(title,topics,owner='frontend-developer')=>({owner,title,acceptance:'Works',...(topics?{topics}:{})})
  const page='Page with the last deploy, a rollback and production incidents'
  assert.deepEqual(topicsIn(page+' and the next Deploy. CI/CD'),['deploy','rollback','production','ci/cd'])
  assert.deepEqual(topicsIn('صفحة بتعرض آخر deploy والـrollback'),['deploy','rollback'])
  assert.deepEqual(topicsIn('Private payments page with passwords, tokens, permissions, privacy, security and customer data. كلمة السر والدفع والصلاحيات والخصوصية'),[])
  assert.equal(classify(task(page)),'critical')
  assert.equal(classify(task(page,['production'])),'sensitive')
  assert.equal(classify(task(page,topicsIn(page))),'implementation')
  // One decision covers the exact words that the owner saw, and nothing that only looks like them.
  assert.equal(classify(task('Show deployments',['deploy'])),'sensitive')
  assert.equal(classify(task('الصفحة بتعرض آخر deploy',['deploy'])),'implementation')
  // Whatever a board says, protected words and protected jobs stay protected.
  for(const word of ['payments','passwords','permissions','tokens','privacy'])assert.equal(classify(task('Page for '+word,[word])),'sensitive',word)
  for(const word of ['security','authentication','secrets','encryption'])assert.equal(classify(task('Page for '+word,[word])),'critical',word)
  assert.equal(classify(task('Page with customer data',['customer','data'])),'sensitive')
  assert.equal(classify(task('Page about a deploy',['deploy'],'devops-engineer')),'sensitive')
  assert.equal(classify(task('Page about a deploy',['deploy'],'security-engineer')),'critical')
  // A word with a second meaning, or a name that holds a protected word, is no topic. These all count as before.
  for(const title of ['صفحة استرجاع الفلوس للعميل','صفحة استرجاع كلمة السر','Account recovery by email link','Integration with the bank','Migration of the accounts','Show the deploy_token of each service','Show deployPassword','Show the deploy key of each service']){
    assert.deepEqual(topicsIn(title),[],title)
    assert.equal(classify(task(title,['استرجاع','recovery','integration','migration','deploy','deploy_token','deploypassword'])),'sensitive',title)
  }
  assert.equal(classify(task('Show the deploy-token',['deploy'])),'sensitive')
  for(const title of ['List of production data','Production access for the team','Production users','تصدير بيانات الإنتاج'])assert.equal(classify(task(title,['production','إنتاج'])),'critical',title)
  assert.equal(classify(task('صفحة بتعرض مفتاح النشر',['نشر'])),'sensitive')
  // No automatic choice opens the shared bot, because the owner answered for this company only.
  const models=['sonnet','instinct','agy:demo'],options={shared:true,antigravity:true,claudeLimit:2}
  assert.equal(decide(task('Lunch page'),models,options,0).provider,'instinct')
  assert.equal(decide(task('Page about a deploy',['deploy']),models,options,0).provider,'sonnet')
  assert.equal(decide(task('Test the last deploy',['deploy'],'qa-engineer'),models,options,0).provider,'agy:demo')
})

test('implementation with fixture-based acceptance retains implementation routing',()=>{
  const models=['haiku','sonnet']
  const task={owner:'frontend-developer',title:'Implement React frontend with charts and role-aware UI',acceptance:'Verify responsive screens, role-based flows and component tests against agreed fixtures.'}
  const route=(overrides={})=>decide({...task,...overrides},models,{claudeLimit:2},0)
  assert.deepEqual(route(),{tier:'implementation',provider:'sonnet',hold:''})
  assert.equal(route({acceptance:'Verify RBAC with fixtures'}).tier,'critical')
  assert.equal(route({acceptance:'Private fixtures'}).tier,'sensitive')
  assert.equal(route({title:'Prepare React component fixtures'}).tier,'routine')
  assert.equal(route({title:'Implement fixtures for React frontend'}).tier,'routine')
  assert.equal(route({title:'تطوير واجهة المستخدم',acceptance:'اختبارات الوحدة'}).tier,'implementation')
  assert.equal(route({owner:'backend-developer',title:'Build ASP.NET Core 8 backend',acceptance:'Unit tests'}).tier,'implementation')
  assert.equal(route({owner:'qa-engineer'}).tier,'routine')
})
