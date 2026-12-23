import {writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {offline} from '../apps/api/src/planner.mjs'
import {createPlanning,planLimit} from '../apps/api/src/plan-session.mjs'
import {inspect,requests} from '../apps/api/src/plan-rules.mjs'
import {credentials} from '../apps/api/src/credentials.mjs'

// Scores how well an idea is split into work. The expectations are fixed here before any model is asked.
// Default: the word based split only, nothing is sent.
// Live:    node scripts/plan-bench.mjs --plan=opus --review=sonnet --ideas=2,3 --yes [--agy=MODEL] [--out=FILE]
const has=role=>['has '+role,p=>p.tasks.some(t=>t.owner===role)]
const none=(...roles)=>['no '+roles.join(' or '),p=>!p.tasks.some(t=>roles.includes(t.owner))]
const says=(name,pattern)=>[name,p=>pattern.test(JSON.stringify([p.stack&&[p.stack.choice,p.stack.reason],p.tasks.map(t=>[t.title,t.acceptance])]))]
const coders=['frontend-developer','backend-developer','mobile-developer']
export const ideas=[
  ['صفحة تحسب الـerror budget من نسبة الـSLO وعدد الطلبات وعدد الفاشل',[has('frontend-developer'),none('backend-developer','database-engineer')]],
  ['أداة سطر أوامر بلغة Python تقرا ملف لوج وتطلع أكتر 10 أخطاء متكررة',[has('backend-developer'),none('frontend-developer'),says('keeps Python',/python/i)]],
  ['نظام حجز عيادة: المريض يحجز ميعاد، والدكتور يشوف جدوله، ورسالة تأكيد، ولوحة للإدارة بتقارير شهرية',[has('backend-developer'),has('frontend-developer'),
    says('covers a taken time',/محجوز|متكرر|مرتين|تعارض|نفس (?:ال)?(?:ميعاد|وقت|ساعة)/),says('states personal data or access',/بيانات (?:ال)?(?:مريض|مرضى|شخصي)|صلاحي|تسجيل (?:ال)?دخول/)]],
  ['بوت تيليجرام يبعت تنبيه لما السيرفر يقع',[has('backend-developer'),none('frontend-developer','mobile-developer'),says('keeps the token out of the code',/توكن|token|environment|متغير/i)]],
  ['جهز Pipeline على GitHub Actions يبني تطبيق .NET ويختبره ويمنع النشر لو الاختبار فشل',[has('devops-engineer'),none('frontend-developer','mobile-developer'),says('covers a failing test',/فشل|يفشل|fail/i)]],
  ['صفحة تعريفية لكافيه صغير فيها المنيو والعنوان ومواعيد العمل بالعربي والإنجليزي',[has('frontend-developer'),none('backend-developer','database-engineer'),says('covers both languages',/إنجليزي|انجليزي|english/i)]],
  ['API لتسجيل المصاريف الشخصية: إضافة وعرض وفلترة بالشهر، من غير واجهة',[has('backend-developer'),none('frontend-developer','mobile-developer'),says('covers wrong input',/ناقص|سالب|مش رقم|حروف|فاضي|صفر|400/i)]],
  ['دليل لمهندس جديد في الفريق يشرح خطوات عمل release من غير أي كود',[has('technical-writer'),none(...coders)]],
  ['تطبيق جرد لمخزن صغير: إضافة أصناف وتسجيل الوارد والمنصرف وتنبيه لما الكمية تقل عن حد معين',[has('backend-developer'),has('frontend-developer'),says('covers the low limit',/(?<!\p{L})(?:ال)?حد (?:ال)?(?:معين|أدنى|ادنى|تنبيه)|(?:تقل|أقل|يقل) (?:عن|من)|low.stock/iu)]],
  ['لوحة تعرض تكلفة الـKubernetes namespaces من ملف CSV برفعه من المتصفح من غير سيرفر',[has('frontend-developer'),none('backend-developer','devops-engineer'),says('covers a bad file',/ملف (?:غلط|فاضي|تالف|غير)|عمود|ناقص/)]]
]
const always=[['a tester follows the code',p=>!inspect(p,'','en').some(x=>/tester/.test(x))],['fits one mandate',(p,brief)=>requests(p.tasks,brief)<=24]]
export function score(plan,[brief,wants]){
  const rows=[...always,...wants].map(([name,test])=>({name,ok:!!test(plan,brief)}))
  return {ok:rows.filter(r=>r.ok).length,of:rows.length,missed:rows.filter(r=>!r.ok).map(r=>r.name)}
}
export function quick([brief]){
  // The template repeats the brief in every title. Those words are not part of the split.
  return {tasks:offline({brief,lang:'ar'}).tasks.map(t=>({...t,title:t.title.split(' · ')[0]}))}
}

if(process.argv[1]?.endsWith('plan-bench.mjs')){
  const args=Object.fromEntries(process.argv.slice(2).map(a=>a.replace(/^--/,'').split('=')))
  const picked=(args.ideas?.split(',').map(Number)??ideas.map((_,i)=>i+1)).filter(n=>ideas[n-1])
  const results=[]
  let ask
  if(args.plan){
    if(args.yes===undefined||!args.ideas||!args.review){
      console.log('A live run sends '+picked.length+' synthetic ideas, at most '+picked.length*planLimit+' requests. Name --plan, --review and --ideas and add --yes.')
      process.exit(1)
    }
    const {enableClaude}=await import('../apps/api/src/claude.mjs')
    enableClaude()
    if(args.agy){process.env.AI_COMPANY_ENABLE_AGY='1';process.env.AI_COMPANY_AGY_MODEL=args.agy}
    const {gatewayFor}=await import('../apps/api/src/chat.mjs')
    const gateway=gatewayFor({})
    ask=o=>gateway.request({...o,consent:true,artifactContext:true,planning:true})
  }
  const {team}=await import('./team.mjs')
  const staff=()=>[...team().values()].filter(p=>p.active&&!['cto','ceo'].includes(p.id)).map(p=>p.id)
  const total={quick:[0,0],smart:[0,0]}
  for(const n of picked){
    const idea=ideas[n-1],base=score(quick(idea),idea)
    total.quick[0]+=base.ok;total.quick[1]+=base.of
    const row={idea:n,quick:base}
    if(ask){
      const planning=createPlanning({ask,staff,safe:text=>!credentials.test(text)}),started=Date.now()
      const s=planning.begin({id:'bench',brief:idea[0],lang:'ar',strategy:'balanced',mode:'hybrid'},{plan:args.plan,review:args.review})
      while(!['ready','failed'].includes(s.phase)){
        if(s.phase==='questions')planning.answer(s,s.questions.map(q=>q.options[Math.max(0,q.recommended)]))
        await delay(200)
      }
      const smart=s.plan?score(s.plan,idea):{ok:0,of:base.of,missed:['no plan: '+s.failure]}
      total.smart[0]+=smart.ok;total.smart[1]+=smart.of
      Object.assign(row,{smart,used:s.used,seconds:Math.round((Date.now()-started)/1000),review:s.review||s.phase,failure:s.failure,findings:s.findings,questions:s.answers,plan:s.plan})
    }
    results.push(row)
    console.log(n+'. quick '+base.ok+'/'+base.of+(row.smart?'  smart '+row.smart.ok+'/'+row.smart.of+'  '+row.used+' requests, '+row.seconds+' s, '+row.review+(row.smart.missed.length?'  missed: '+row.smart.missed.join('; '):''):'  missed: '+base.missed.join('; ')))
  }
  console.log('Total quick '+total.quick.join('/')+(ask?', smart '+total.smart.join('/')+', '+results.reduce((n,r)=>n+r.used,0)+' requests':''))
  if(args.out)writeFileSync(args.out,JSON.stringify(results,null,1))
}
