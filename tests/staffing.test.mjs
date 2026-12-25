import test from 'node:test'
import assert from 'node:assert/strict'
import {apartFrom,choose,closed,corrector,judge,makerOf,marked,measure,planned,routeOf} from '../apps/api/src/staffing.mjs'
import {decisions,laterOf,planPrompt,readPlan,reviewPrompt} from '../apps/api/src/plan-rules.mjs'
import {verdict} from '../apps/api/src/reviews.mjs'

const task=(owner,title='Lunch part',maker)=>({owner,title,acceptance:'Covers the lunch list',...(maker?{maker}:{})})
const google='agy:Test'
const pick=(t,extra={})=>Object.values(choose({task:t,strong:true,google,...extra})).join(' ')

test('the job decides the maker, whatever words the title holds',()=>{
  assert.equal(pick(task('frontend-developer','Page for the design review')),'sonnet role')
  assert.equal(pick(task('ui-ux-designer')),'opus role')
  assert.equal(pick(task('technical-writer','README')),google+' role')
  assert.equal(pick(task('qa-engineer','Test steps for the design')),google+' role')
  assert.equal(pick(task('backend-developer','Difficult engine','opus')),'opus plan')
})

test('limits and failures come before the plan',()=>{
  // Google never writes code or sees protected work, even when the plan says so.
  assert.equal(pick(task('backend-developer','Engine','google')),'sonnet private')
  assert.equal(pick(task('technical-writer','Guide'),{shut:true}),'sonnet private')
  assert.equal(pick(task('technical-writer','Guide'),{shut:true,helper:'local:x'}),'sonnet private')
  assert.equal(pick(task('technical-writer','Guide'),{long:true}),'sonnet long')
  assert.equal(pick(task('technical-writer','Guide'),{google:''}),'sonnet away')
  assert.equal(pick(task('technical-writer','Guide'),{back:true,failed:1}),'sonnet failed')
  assert.equal(pick(task('ui-ux-designer'),{strong:false}),'sonnet limit')
  assert.equal(pick(task('frontend-developer'),{failed:2}),'opus failed')
  assert.equal(pick(task('frontend-developer'),{failed:2,strong:false}),'sonnet role')
  assert.equal(pick(task('technical-writer','Guide'),{helper:'local:x'}),'local:x local')
  assert.equal(pick(task('technical-writer','Guide'),{helper:'local:x',back:true}),'sonnet failed')
  for(const text of ['Holds patient records and passwords','Shows customer data','كلمة السر للموظفين','بيانات العملاء'])
    assert.equal(closed({task:task('technical-writer'),parents:[{title:text,acceptance:''}]}),true,text)
  assert.equal(closed({task:task('technical-writer'),brief:'A lunch page',material:true}),true)
  // The job itself may be protected, and so may a decision or an earlier message.
  for(const owner of ['devops-engineer','database-engineer'])assert.equal(closed({task:task(owner,'Runbook','google')}),true,owner)
  assert.equal(closed({task:task('technical-writer'),also:[undefined,'Payroll numbers are confidential']}),true)
  assert.equal(closed({task:task('technical-writer'),also:['Technology: HTML','Not in this version: payments and login']}),false)
  assert.deepEqual(['Internal only: supplier prices','البيانات السرية','<main role="main">Log in</main>'].map(marked),[true,true,false])
  assert.equal(closed({task:task('technical-writer'),parents:[task('frontend-developer')],brief:'A lunch page that we deploy'}),false)
  // The owner's word about a service name covers the task, what it reads and what was said about it. Nothing else opens.
  const guide={...task('technical-writer','Guide to the row of checkout-api'),topics:['checkout-api']},page={...task('frontend-developer'),acceptance:'checkout-api is listed'}
  assert.equal(closed({task:{...guide,topics:undefined},parents:[page]}),true)
  assert.equal(closed({task:guide,parents:[page],brief:'A page with checkout-api',also:['The row of checkout-api is missing']}),false)
  for(const text of ['Users sign up, then log into the page','Guide for admins','يدخل بكلمة سر','إنشاء حساب للموظف','Only the author can edit','A note can be deleted by its author','تاريخ انتهاء صلاحية الجلسة'])assert.equal(closed({task:task('technical-writer'),brief:text}),true,text)
  for(const text of ['Every change is logged in the list','طريقة حساب الإجمالي','A minus sign in red','The author of each note','تاريخ انتهاء الصلاحية'])assert.equal(closed({task:task('technical-writer'),brief:text}),false,text)
  for(const text of ['Pay at the checkout','A page with auth-service','Holds passwords'])assert.equal(closed({task:guide,parents:[{title:text,acceptance:''}]}),true,text)
})

test('a maker corrects its own work once, and another model reviews it',()=>{
  assert.equal(corrector({author:'sonnet',strong:true}),'sonnet')
  assert.equal(corrector({author:'sonnet',strong:true,again:true}),'opus')
  assert.equal(corrector({author:google,strong:true,google}),google)
  assert.equal(corrector({author:google,strong:true,google,shut:true}),'sonnet')
  assert.equal(corrector({author:'opus',strong:false}),'sonnet')
  assert.deepEqual(judge({author:'sonnet',strong:true}),{provider:'opus'})
  assert.deepEqual(judge({author:'opus',strong:true}),{provider:'sonnet'})
  assert.deepEqual(judge({author:'sonnet',strong:true,google}),{provider:google})
  assert.deepEqual(judge({author:google,strong:true,google}),{provider:'sonnet'})
  // One that approves everything and lets faults through is not asked again for a while.
  assert.deepEqual(judge({author:'sonnet',strong:true,google,records:{google:{reviews:6,caught:0,missed:2}}}),{provider:'opus',why:'record'})
})

test('the record comes from what really happened to the work',()=>{
  const at=n=>1e12+n*60000,by=[{role:'code-reviewer',provider:google}]
  const log=[
    {at:at(0),kind:'draft',task:'T001',provider:'opus'},{at:at(6),kind:'review',task:'T001',by},
    {at:at(7),kind:'return',task:'T001',detail:'2'},{at:at(7),kind:'revise',task:'T001',provider:'sonnet',from:['tester'],by:[{role:'code-reviewer',provider:'opus'}]},{at:at(10),kind:'revise',task:'T001',provider:'sonnet',from:['code-reviewer']},
    {at:at(11),kind:'revise',task:'T001',provider:'sonnet',from:['inputs']},{at:at(12),kind:'answer',action:'accept',task:'T001'},
    {at:at(20),kind:'draft',task:'T002',provider:google},{at:at(21),kind:'accept',task:'T002',by:[]},
    {at:at(-50000),kind:'draft',task:'T003',provider:'haiku'}]
  const {opus,sonnet,google:other,haiku}=measure([log,[null,{kind:'draft',task:'T009',at:at(1),provider:null}]],at(30))
  assert.deepEqual([opus.tasks,opus.first,opus.returned,opus.defects,opus.minutes,opus.caught],[1,0,1,2,6,1])
  assert.deepEqual([sonnet.tasks,sonnet.first,sonnet.returned],[1,0,1])
  assert.deepEqual([other.tasks,other.first,other.reviews,other.missed],[1,1,1,1])
  assert.equal(haiku,undefined)
  assert.equal(pick(task('technical-writer'),{records:{google:{tasks:4,first:1}}}),'sonnet record')
})

test('the one report of small work comes from another model than the page, when there is one',()=>{
  const google='agy:Test'
  assert.equal(apartFrom({author:'opus',strong:true,google}),'sonnet')
  assert.equal(apartFrom({author:'sonnet',strong:true,google}),'opus')
  assert.equal(apartFrom({author:'sonnet',strong:false,google}),google)
  // Private work and a missing second provider leave one model.
  assert.equal(apartFrom({author:'sonnet',strong:false,google,shut:true}),'sonnet')
  assert.equal(apartFrom({author:'sonnet',strong:false}),'sonnet')
  // Nobody checks this report again, so poor earlier work or reviews count.
  for(const row of [{tasks:4,first:1},{reviews:9,caught:0,missed:3}])
    assert.equal(apartFrom({author:'sonnet',strong:false,google,records:{google:row}}),'sonnet',JSON.stringify(row))
  assert.equal(apartFrom({author:'sonnet',strong:false,google,records:{google:{tasks:4,first:3,reviews:9,caught:3,missed:1}}}),google)
})

test('a plan names a maker and a direction, and the reviewer adds a second idea',()=>{
  const row=(owner,maker,after=[])=>({title:'Part '+owner,owner,maker,acceptance:'Works',reason:'Fits',after})
  const raw=JSON.stringify({stack:{choice:'HTML',reason:'Simple'},look:['Ink on paper','One long ruler'],tasks:[row('frontend-developer','opus'),row('qa-engineer','robot',[0])],later:[]})
  const plan=readPlan(raw,['frontend-developer','qa-engineer'])
  assert.deepEqual(plan.tasks.map(t=>t.maker),['opus','google'])
  assert.deepEqual(plan.look,['Ink on paper','One long ruler'])
  const s={brief:'A lunch page',lang:'en',workshop:true,answers:[],plan,records:{google:{reviews:6,missed:2}}}
  assert.match(planPrompt(s,['qa-engineer']),/"reviews":6,"missed":2/)
  assert.match(planPrompt(s,['qa-engineer']),/fonts\/alexandria\.css/)
  assert.match(reviewPrompt(s,[]),/Add "idea" to the JSON/)
  assert.doesNotMatch(reviewPrompt({...s,plan:{...plan,look:[]}},[]),/Add "idea"/)
  assert.deepEqual(decisions({...s,full:true,idea:'A clock',kept:true}).slice(1),['Look: Ink on paper','Look: One long ruler','Second idea for the look, use it only where it is stronger: A clock'])
  assert.ok(decisions({...s,plan:{...plan,look:['x'.repeat(420)]},idea:'y'.repeat(420),kept:true}).every(line=>line.length<=460))
  // One strong maker of small work gets the look and the extras as advice. Guarded things stay out.
  const later=['Open a crontab file','Sign in with an account','Private notes','Other time zones','Sort by author','Accept donations by card'],small={...s,plan:{...plan,later}}
  assert.deepEqual(decisions(small).slice(1),['Proposed look, the maker may choose a better one for the use: Ink on paper','Proposed look, the maker may choose a better one for the use: One long ruler',
    'Not required, the maker adds the small ones that help the user: Open a crontab file, Other time zones, Sort by author','Not in this version: Sign in with an account, Private notes, Accept donations by card'])
  assert.deepEqual(decisions({...small,full:true}).slice(-1),['Not in this version: '+later.join(', ')])
  assert.match(decisions({...small,lang:'ar'}).join('\n'),/اقتراح للشكل[^\n]*Ink on paper[\s\S]*المنفذ يضيف منه الصغير[^\n]*Open a crontab file[\s\S]*برا النسخة دي: Sign in/)
  for(const text of ['Monthly subscription','Pay online',"Save customers' phone numbers",'Share a link','Send reminders by email','الدفع بالكارت','اشتراك شهري','أرقام تليفونات العملاء','رابط مشاركة للمهام'])
    assert.deepEqual(laterOf({...s,plan:{...plan,later:[text]}}),{add:[],out:[text]},text)
  for(const text of ['استيراد crontab من ملف بدل اللصق','مناطق زمنية تانية غير القاهرة','تصدير مواعيد المهام لملف ics','A light theme'])
    assert.deepEqual(laterOf({...s,plan:{...plan,later:[text]}}).add,[text],text)
  // The line of allowed extras never moves the text work to another provider.
  for(const lang of ['en','ar'])assert.equal(closed({task:task('qa-engineer'),also:decisions({...small,lang})}),false)
  // The owner can edit that line, and a protected item in it still counts.
  for(const lang of ['en','ar'])assert.equal(closed({task:task('qa-engineer'),also:decisions({...small,lang}).map(line=>/^(Not required|مش مطلوب)/.test(line)?line+(lang==='ar'?'، ':', ')+'keep medical records':line)}),true)
  assert.ok(decisions({...small,plan:{...plan,look:['x'.repeat(420)],later:Array(6).fill('y'.repeat(120))}}).every(line=>line.length<=460))
  assert.deepEqual(['opus','sonnet','google'].map(m=>makerOf({route:routeOf(m),modelId:m==='google'?'Gemini':m})),['opus','sonnet','google'])
  assert.equal(makerOf({route:'instinct',modelId:'instinct'}),undefined)
  assert.equal(planned('google',task('frontend-developer')),'sonnet')
})

test('only a marked line counts as a defect',()=>{
  const of=text=>verdict(text,()=>false)
  assert.equal(of('APPROVE\nGood. Suggestion: a softer colour.').defects,undefined)
  assert.equal(of('APPROVE\nGood.\nDEFECT: none').defects,undefined)
  assert.equal(of('APPROVE\nGood.\nDEFECT: index.html: the counter stops at 9\n- **DEFECT**: x').defects,1)
  assert.equal(of('CHANGES_REQUESTED\nTwo faults.\nDEFECT: a.js: wrong sum\nDEFECT: b.js: no message').defects,2)
})
