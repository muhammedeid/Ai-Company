import {useState} from 'react'
import type {Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import {PagePreview} from './PagePreview'
import {Pictures,type Picture} from './Pictures'
import {Checks,TriedSummary,wasTried} from './Tried'
import {finding,type Check,type Tried} from './findings.mjs'
import {whys} from '../RouteReason'
import './mandate.css'

type Vote={role:string;provider?:string;verdict:string;finding:string}
export type Ask={task:string;owner:string;kind:string;folder:string;detail?:string;defects?:string[];fixable?:boolean;set?:string;publish?:boolean;retest?:boolean;investigate?:boolean;rebuild?:boolean;unrun?:boolean;tests?:Check[];checks?:string}
type Entry={at:number;kind:string;task?:string;owner?:string;provider?:string;reason?:string;detail?:string;action?:string;tests?:number;failed?:number;from?:string[];by?:{role:string;provider?:string}[]}
export type MandateState={state:'none'|'active'|'paused'|'finished';reason?:string;phase?:string;offer:{scope:string;requests:number;days:number;short?:boolean;workshop?:string;local:string[];cloud:string[];github:{mode:string;account:string;repo:string;name:string}}
  last?:{unread:boolean;open:number;left:number}
  limit?:number;used?:number;antigravity?:boolean;opus?:boolean;workshop?:boolean;expires?:number;local?:string;github?:string;repo?:string;uploads?:Record<string,string>;asks?:Ask[];answers?:{task:string;action:string}[];log?:Entry[];turn?:boolean;closing?:boolean}
type Version={folder:string;files:string[];at:number;ready:boolean;votes:Vote[];provider?:string;pictures?:Omit<Picture,'data'>[]}
type Props={value:MandateState;items:{id:string;folder:string;files:string[];votes:Vote[];ci?:string;ciLink?:string;ciLoose?:string;ciRan?:string;ciFailed?:number[];tests?:Check[];checks?:Check[];proof?:Check[];tried?:Tried;remark?:boolean;versions?:Version[];workshop?:number;pictures?:Omit<Picture,'data'>[];notes?:string[];effort?:{requests:number;turns:number;output:number}}[];project:string;data:Snapshot;t:Translate;busy:boolean;occupied:boolean
  send:(body:object)=>Promise<string>;open:(task:string)=>void;page:(task:string,folder:string,index:number)=>Promise<string>;pictures:(task:string,folder:string)=>Promise<Picture[]>;like:(task:string,folder:string,name:string,note:string)=>Promise<void>;now?:{id:string;title:string;owner:string;provider:string;last?:boolean;step?:{round:number;act:string}}[]}

const decisions=['design','look','technology','access','database','operations','sensitive','code','criteria','evidence','unlisted','unproven','remarks']
const coders=['frontend-developer','backend-developer','mobile-developer']
const vendor=(id='')=>!id||id==='saved'?'':id.startsWith('agy:')?'Antigravity':id.startsWith('local:')?id.slice(6):id==='instinct'?'Instinct':id==='owner'?'':'Claude '+id[0]!.toUpperCase()+id.slice(1)

export function Mandate({value,items,project,data,t,busy,occupied,send:post,open,page,pictures,like,now=[]}:Props){
  const [requests,limit]=useState(value.offer.short?10:value.offer.requests)
  const [antigravity,google]=useState(true)
  const [opus,strong]=useState(true)
  const [own,helper]=useState('')
  const [bench,arrange]=useState(true)
  const able=value.offer.workshop==='ready'
  const hub=value.offer.github
  const [upload,choose]=useState(value.github??hub.mode)
  const [repo,rename]=useState(value.repo||hub.name)
  const [writing,write]=useState('')
  const [note,say]=useState('')
  const [hold,keep]=useState(false)
  const [showing,display]=useState('')
  // A refusal is explained beside the button that was pressed, and the words that the owner wrote stay there.
  const [refusal,refuse]=useState<{at:string;code:string}>()
  async function send(body:{action:string;task?:string;[key:string]:unknown}){
    refuse(undefined)
    const code=await post(body)
    if(code)refuse({at:body.task??'',code})
    return !code
  }
  const tasks=data.tasks.filter(x=>x.project===project)
  const title=(id?:string)=>tasks.find(x=>x.id===id)?.title??id??''
  const name=(id:string)=>id==='owner'?t('إنت','You'):id==='ci'?t('البناء','The build'):id==='tester'?t('الاختبار','Testing'):id==='inputs'?t('مهمة سابقة اتغيرت','An earlier task changed'):id==='coordinator'?t('المكتب','The Office'):data.employees.find(e=>e.id===id)?.role??id
  const {state,used=0,asks=[],log=[]}=value
  const cap=value.limit??0
  const amounts=[...(value.offer.short?[5]:[]),10,20,30].map(n=><option key={n} value={n}>{n}</option>)
  // The end of a project often needs only a few more.
  const [extra,add]=useState(4)
  const why:Record<string,[string,string]>={
    design:[t('اتجاه التصميم','The design direction'),t('ده الشكل اللي الواجهة كلها هتتبني عليه. افتحه، واعتمده لو عاجبك أو اكتب إيه يتغير.','The whole interface is built on this look. Open it, then accept it or say what should change.')],
    look:[t('شكل الصفحة النهائي','How the finished page looks'),t('المراجعين وافقوا والبناء نجح، بس إنت لسه ما شفتهاش. افتحها على كمبيوتر وموبايل، واعتمدها أو اكتب إيه يتغير.','Reviewers approved it and the build passed, but you have not seen it yet. Open it on a computer and a phone, then accept it or say what should change.')],
    technology:[t('اختيار تقني للمشروع','A technology choice'),t('هيأثر على التكلفة والتشغيل بعد كده. اقرا الاختيار والبديل قبل ما تعتمده.','It affects cost and operations later. Read the choice and the alternative before you accept.')],
    access:[t('قرار أمان أو صلاحيات','A security or access decision'),t('مين يدخل وعلى إيه قرارك إنت.','Who can reach what is your decision.')],
    database:[t('قرار قاعدة بيانات','A database decision'),t('تغيير البيانات صعب يرجع. راجع خطوات الرجوع.','Data changes are hard to undo. Check the recovery steps.')],
    operations:[t('قرار تشغيل أو نشر','An operations decision'),t('ده مجالك، فرأيك أهم من رأي الموديل.','This is your field, so your view counts more than a model’s.')],
    sensitive:[t('شغل فيه أمان أو دفع أو بيانات، أو إنت طلبت يستناك','It touches security, payments or data, or you asked for it to wait'),t('الأنواع دي مبتتعتمدش من غيرك.','These are never accepted without you.')],
    code:[t('كود اتراجع ومحدش شغّله','Reviewed code that nobody has run'),t('المراجعين قروه بس. جرّبه بنفسك قبل ما تعتمده.','Reviewers only read it. Try it yourself before you accept.')],
    criteria:[t('مهمة من غير معيار قبول','A task without acceptance criteria'),t('مفيش معيار يتقاس عليه، فالحكم ليك.','There is nothing to measure it against, so you decide.')],
    unlisted:[t('تقرير اختبار من غير قايمة عيوب','A test report without a defect list'),t('المنسق مش عارف فيه عيوب ولا لأ. اقراه قبل ما تعتمده.','The orchestrator cannot tell whether it found defects. Read it before you accept.')],
    defects:[t('الاختبار لقى عيوب لسه مفتوحة','Testing found defects that are still open'),t('المشروع مش هيخلص قبل ما تتصلح أو تقبلها زي ما هي.','The project cannot finish until they are fixed or you accept them as they are.')],
    parts:[t('أجزاء المشروع مش متفقة مع بعض','Parts of the project do not agree'),t('كل جزء لوحده سليم، بس المراجعة الأخيرة قرت المشروع كله ولقت ده. قرر قبل ما تستلم.','Each part is fine alone, but the last review read the whole project and found this. Decide before you accept the work.')],
    unproven:[t('اختبارات القبول ما اتشغلتش على النسخة دي','The acceptance tests did not run on this revision'),t('البناء فتح الصفحة بس. جرّبها بنفسك أو اطلب تعديل.','The build only opened the page. Try it yourself or ask for a change.')],
    remarks:[t('المراجعين وافقوا وسابوا عيوب','Reviewers approved it and still named faults'),t('التصليحات المسموحة خلصت. اقرا سطور DEFECT تحت، واقبلها كده أو اطلب تعديل.','The allowed corrections are used. Read the DEFECT lines below, then accept it as it is or ask for a change.')],
    evidence:[t('مفيش مراجعة مسجلة','No recorded review'),t('اقرا الملفات قبل ما تعتمد.','Read the files before you accept.')],
    publish:[t('الكود لسه ما اترفعش على GitHub','The code is not on GitHub yet'),''],
    sql:[t('محتاجة اختبار قاعدة بيانات','Needs a database check'),t('القبول مقفول لحد ما الاختبار ينجح.','Accepting stays locked until the check passes.')],
    build:[t('البناء محتاجك','The build needs you'),t('ارفع النسخة الحالية أو راجع نتيجة GitHub Actions. المنسق مبيرفعش من غير إذنك.','Publish this revision or check the GitHub Actions result. The orchestrator never publishes without you.')],
    doubt:[t('تحقيق فتحه بناء مش مؤكد','An investigation from a build that proves little'),t('البناء اللي فتح المهمة دي اشتغل على حاجة مش متسجلة عند المكتب، فالعطل ممكن مايكونش من شغل الفريق. شوف البناء الأول، وابدأها لو لسه محتاجها أو اقفلها.','The build that opened this task ran on something the Office has no record of, so the fault may not come from the team. Look at the build first, then start it if you still need it or close it.')],
    stuck:[t('المنسق وقف هنا','The orchestrator is stuck here'),t('مش هيكمّل فيها لوحده. اكتب توجيه محدد وهو يبدأ محاولات جديدة.','It does not continue on its own. Write one specific instruction to start fresh attempts.')],
    uncertain:[t('طلب اتبعت ونتيجته مش معروفة','A request was sent and its outcome is unknown'),t('ممكن يكون اتحسب من حصتك. لو تعيده هيتحسب طلب جديد.','It may have counted against your quota. Trying again uses another request.')],
    held:[t('المهمة متوقفة لسبب تاني','The task is on hold'),t('افتحها وشوف السبب.','Open it to see the reason.')]
  }
  const changed:[string,string]=[t('البناء اشتغل على مستودع فيه commit مش متسجل عند المكتب','The build ran on a repository with a commit that the Office has no record of'),t('غالبًا حد عدّل حاجة على GitHub. شوف آخر commits في المستودع قبل ما تقرر. لو اعتمدت، اعتمادك بيشمل التعديل ده كمان.','Somebody probably changed something on GitHub. Look at the latest commits before you decide. If you accept, your acceptance covers that change too.')]
  const outside:[string,string]=[t('البناء اشتغل بفحص مش بتاع المكتب','The build did not run with the check of the Office'),t('المستودع ده بيشغّل فحص مكتوب بره المكتب أو قبل آخر تحديث، فنتيجته لوحدها مش كفاية. شوف البناء على GitHub أو جرّب النسخة قبل ما تقرر.','This repository runs a check that was written outside the Office or before its last update, so its result alone is not enough. Read the build on GitHub or try the version before you decide.')]
  // The same questions about a version that the Office has already used on this computer.
  const ran:Record<string,[string,string]>={
    code:[t('كود اتراجع واتجرّب على جهازك بس','Reviewed code that ran only on this computer'),t('مفيش بناء على GitHub للنسخة دي. افتحها واستخدمها قبل ما تعتمدها.','GitHub has not built this revision. Open it and use it before you accept.')],
    unproven:[t('اختبارات القبول ما اتشغلتش على GitHub للنسخة دي','The acceptance tests did not run on GitHub for this revision'),t('هناك الصفحة اتفتحت بس. شوف نتيجة جهازك تحت، وجرّبها بنفسك أو اطلب تعديل.','The build only opened the page. See what this computer found below, then try it yourself or ask for a change.')]
  }
  const paused:Record<string,string>={
    owner:t('إنت وقفته. مفيش طلبات بتتبعت.','You stopped it. Nothing is being sent.'),
    requests:t('الطلبات المتفق عليها خلصت. زوّدها لو عايزه يكمّل.','The agreed requests are used up. Add more to continue.'),
    scope:t('المهام أو وصف المشروع اتغيروا بعد موافقتك. راجعهم وكمّل لو موافق.','Tasks or the brief changed after you approved. Check them, then continue if you agree.'),
    restart:t('المكتب اتقفل واتفتح. المنسق مبيكملش لوحده بعدها.','The office restarted. The orchestrator does not continue on its own after that.'),
    expired:t('مدة التفويض خلصت. ابدأ تفويض جديد.','The mandate expired. Start a new one.'),
    provider:t('المزوّد مش متاح دلوقتي. جرّب كمان دقيقة.','The provider is unavailable. Try again in a minute.'),
    failures:t('تلات محاولات ورا بعض فشلوا. شوف السجل قبل ما تكمّل.','Three runs in a row failed. Read the log before you continue.'),
    changed:t('حاجة اتغيرت أثناء الشغل. راجع اللوحة وكمّل.','Something changed during the work. Check the board, then continue.')
  }
  const failed:Record<string,string>={program:t('Claude Code على الجهاز ما نجحش في اختبار العزل','Claude Code on this computer did not pass the folder check'),workshop:t('التسليم ده اتعمل في ورشة، والورشة مقفولة في التفويض ده','this delivery was made in a workshop, which is off in this mandate'),files:t('ملفات الورشة ما ينفعش تتسلم','the workshop files cannot be delivered'),unchecked:t('التقرير رجع من غير اختبارات القبول','the report came back without its acceptance tests'),readonly:t('الموظف رجّع كود، ودوره تقرير بس','the employee returned code, but the role only writes reports'),provider:t('المزوّد مردّش','the provider did not answer'),repeat:t('نفس الخطوة فشلت مرتين','the same step failed twice'),
    revisions:t('التعديلات المسموحة خلصت','the allowed revisions are used'),dependencies:t('مهمة قبلها ناقصة','an earlier task is unfinished'),
    unchanged:t('رجّع نفس الملفات من غير تعديل','it returned the same files'),changed:t('المهمة اتغيرت أثناء الشغل','the task changed during the work'),
    capacity:t('في مهام مفتوحة كتير. اقفل واحدة الأول','too many tasks are open. Finish one first'),inactive:t('الموظف موقوف','the employee is suspended'),
    limit:t('المحتوى أكبر من المسموح','the content is too large'),unsafe:t('المحتوى فيه حاجة شكلها سرية','the content looks confidential'),storage:t('الحفظ على الجهاز فشل','saving on this host failed'),
    cooldown:t('المزوّد في فترة راحة','the provider is cooling down')}
  const refused:Record<string,string>={account:t('حساب GitHub اللي على الجهاز مش هو الحساب المربوط، أو اتفصل. راجعه من الإعدادات.','The GitHub account on this host is not the connected one, or it is signed out. Check it in Settings.'),
    'repo-name':t('اسم المستودع مش صالح.','The repository name is not valid.'),'repo-missing':t('المستودع المربوط مش موجود، أو الحساب مش شايفه.','The linked repository does not exist or this account cannot see it.'),
    'repo-public':t('المستودع عام. الرفع بيتم لمستودع خاص بس.','The repository is public. Uploads go only to a private one.'),'repo-closed':t('المستودع متأرشف أو اسمه اتغير.','The repository is archived or was renamed.'),
    'repo-used':t('المستودع ده فيه شغل تاني، ومحدش لمسه. اختار اسم جديد.','This repository holds other work, so nothing was changed. Choose a new name.'),
    'remote-changed':t('في ملف اتعدّل على GitHub بعد آخر رفع. متمسحش. راجع التعديل الأول.','A file was edited on GitHub after the last upload. It was not overwritten. Check that edit first.'),
    lost:t('GitHub ما ردش والتفويض وقف قبل ما نتأكد. ممكن النسخة تكون وصلت للمستودع. شوفه بنفسك، أو كمّل والمكتب هيتأكد من غير ما يكرر حاجة.','GitHub did not answer and the mandate stopped before the Office could check. The revision may be in the repository. Look there, or continue and the Office checks without adding anything twice.'),
    sent:t('التفويض وقف في نص الرفع. الفرع على GitHub ما اتغيرش، بس ملفات من النسخة دي ممكن تكون وصلت للمستودع الخاص من غير ما تظهر في أي فرع.','The mandate stopped during the upload. The branch on GitHub did not change, but files of this revision may have reached the private repository without showing on any branch.'),
    stopped:t('التفويض وقف قبل الرفع، فمفيش حاجة اترفعت.','The mandate stopped before the upload, so nothing was sent.'),
    unsafe:t('الملفات فيها حاجة شكلها سر أو مفتاح.','The files contain something that looks like a secret or key.'),'reserved-path':t('الملفات بتستخدم مجلد خاص بفحص البناء.','The files use a folder that belongs to the build check.'),
    github:t('GitHub مردّش أو رفض العملية. اتأكد من الإنترنت وجرّب تاني.','GitHub did not answer or refused. Check the connection and try again.')}
  // Names for what the build check found. Other codes keep their technical name.
  const builds:Record<string,string>={acceptance:t('الصفحة مش بتعمل المطلوب في اختبار القبول','the page does not do what an acceptance test expects'),'page-overflow':t('الصفحة بتتحرك بالعرض على الموبايل أو الكمبيوتر','the page scrolls sideways on a phone or computer'),
    'page-error':t('الصفحة بتطلع خطأ وهي بتفتح أو وهي شغالة','the page throws an error while it opens or works'),'page-empty':t('الصفحة بتفتح فاضية','the page opens empty'),
    'page-missing':t('في ملف الصفحة محتاجاه ومش موجود','the page needs a file that is missing'),'page-syntax':t('في ملف سكريبت مكسور','a script file is broken'),
    'code-types':t('الكود مش بيتبني أو نوع قيمة غلط','the code does not compile or a value has the wrong type'),'code-lint':t('في غلطة في الكود بتكسره وهو شغال','a mistake in the code breaks it when it runs'),
    'package-risk':t('مكتبة مستخدمة فيها ثغرة أمان معروفة','a package in use has a known security hole'),'package-missing':t('مكتبة مطلوبة مش بتتسطّب','a package that the code asks for cannot be installed'),
    'not-covered':t('في ملف كود مفيش فحص بيوصله','no check reaches one of the code files')}
  const unreadable=t('الرد جه بشكل مش مفهوم','the reply could not be read')
  const uploads:Record<string,string>={auto:t('تلقائي بعد المراجعة','Automatic, after review'),ask:t('اسألني قبل كل رفع','Ask me before each upload'),off:t('من غير رفع ولا بناء','No upload and no build')}
  const shortName=(url='')=>url.replace('https://github.com/','')
  const uploadFields=<>
    <label>{t('الكود على GitHub','Code on GitHub')}<select data-testid="mandate-github" value={upload} onChange={e=>choose(e.target.value)}>{Object.entries(uploads).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>
    {upload!=='off'&&(hub.repo?<p>{t('المستودع:','Repository:')} <bdi>{shortName(hub.repo)}</bdi></p>:
      <label>{t('اسم المستودع الخاص','Private repository name')}<span className="mandate-repo" dir="ltr"><span>{hub.account}/</span><input data-testid="mandate-repo" maxLength={100} value={repo} onChange={e=>rename(e.target.value.replace(/[^\w.-]/g,'-'))}/></span>
        <small>{t('لو مش موجود، المكتب هيعمله خاص. لو موجود وفيه شغل تاني، مش هيلمسه.','The Office creates it as private if it does not exist. If it holds other work, nothing is changed.')}</small></label>)}
  </>
  const terms={github:hub.mode==='off'?'off':upload,repo:hub.mode==='off'||upload==='off'?'':repo||hub.name}
  function line(e:Entry){
    const who=e.owner?name(e.owner):''
    const ai=vendor(e.provider)
    const by=(e.by??[]).map(v=>name(v.role)+(vendor(v.provider)?' ('+vendor(v.provider)+')':'')).join('، ')
    const chosen=e.reason&&whys(t)[e.reason]?t(' لأن ',' because ')+whys(t)[e.reason]:''
    const because=e.reason?failed[e.reason]??unreadable:''
    return ({
      start:t('وافقت على التفويض بحد ','You approved the mandate, up to ')+e.detail+t(' طلب',' requests'),
      resume:t('التفويض كمّل','The mandate continued'),extend:t('زوّدت الطلبات ','You added requests: ')+e.detail,
      draft:t('كلّف ','Assigned ')+who+(ai?t(' عن طريق ',' through ')+ai:t(' بالرد المحفوظ',' using the saved reply'))+chosen,
      retry:t('إعادة محاولة مع ','Tried again with ')+who+(ai?' · '+ai:'')+chosen,
      review:t('طلب مراجعة من ','Asked for a review by ')+by+(chosen?t('. ','. ')+whys(t)[e.reason!]:''),
      revise:t('رجّعها لـ ','Sent back to ')+who+(ai?' ('+ai+')':'')+' · '+(e.from??[]).map(name).join('، ')+(e.detail==='approach'?t(' · وطلب طريقة مختلفة',' · and asked for a different approach'):''),
      accept:t('اعتمدها بعد موافقة ','Accepted it after approval by ')+by+(e.detail==='build'?t(' وبناء ناجح',' and a passing build'):''),
      return:t('الاختبار لقى عيوب ورجّعها للمبرمج: ','Testing found defects and returned them to the developer: ')+(e.detail??''),
      last:t('مراجعة أخيرة للمشروع كله مع بعض: ','One last review of the whole project: ')+who+(ai?' ('+ai+')':''),
      whole:e.detail==='0'?t('المراجعة الأخيرة: كل الأجزاء متفقة مع بعض','The last review found that all parts agree'):t('المراجعة الأخيرة لقت أجزاء مش متفقة: ','The last review found parts that do not agree: ')+(e.detail??''),
      mend:t('المراجعة الأخيرة رجّعتها: ','The last review sent it back: ')+(e.detail??''),
      skip:e.reason==='requests'?t('المراجعة الأخيرة ماتعملتش، لأن الطلبات خلصت والشغل كله معتمد','The last review was not done, because the requests are used up and all work is accepted'):t('المراجعة الأخيرة ماتعملتش، لأنها فشلت مرتين','The last review was not done, because it failed twice'),
      ask:t('عرضها عليك: ','Brought to you: ')+(why[e.reason??'']?.[0]??e.reason),
      answer:e.action==='accept'?t('إنت اعتمدتها','You accepted it'):e.action==='publish'?t('إنت وافقت على رفع النسخة','You approved this upload'):e.action==='retry'?t('إنت طلبت محاولة جديدة','You asked for another try'):e.action==='restore'?t('إنت رجعت لنسخة سابقة','You went back to an earlier version'):e.action==='drop'?t('إنت قفلت التحقيق','You closed the investigation'):e.action==='investigate'?t('إنت وافقت على التحقيق','You agreed to the investigation'):e.action==='retest'?t('إنت طلبت مراجعة الاختبار نفسه','You asked for the test itself to be corrected'):e.action==='mend'?t('إنت طلبت تصليح الأجزاء اللي مش متفقة','You asked for the parts that do not agree to be corrected'):e.action==='leave'?t('إنت قبلت الأجزاء زي ما هي','You accepted the parts as they are'):e.action==='fix'?t('إنت طلبت تصليح العيوب','You asked for the defects to be fixed'):e.action==='known'?e.reason==='remark'?t('إنت قبلت التقرير وعدّيت ملاحظة المراجع','You accepted the report over the remark of its reviewer'):t('إنت قبلت العيوب زي ما هي','You accepted the defects as they are'):t('إنت طلبت تعديل: ','You asked for a change: ')+(e.detail??''),
      dropped:t('ردك متطبقش لأن المهمة اتغيرت. راجعها تاني.','Your answer was not applied because the task changed. Check it again.')+(e.detail?' “'+e.detail+'”':''),
      published:(e.tests?t('رفع اختبارات القبول (','Uploaded the acceptance tests (')+e.tests+t(') على ',') to '):t('رفع النسخة على ','Uploaded this revision to '))+(e.detail??''),refused:(e.reason==='lost'?t('الرفع مش مؤكد: ','Upload not confirmed: '):t('الرفع ماتمش: ','Not uploaded: '))+(refused[e.reason??'']??e.reason),
      github:t('غيّرت إعداد الرفع: ','You changed the upload setting: ')+(uploads[e.detail??'off']??e.detail),
      build:t('بيتابع البناء على GitHub Actions','Watching the build on GitHub Actions'),
      built:e.reason==='passed'?e.tests?t('البناء نجح، واختبارات القبول عدّت: ','The build and its acceptance tests passed: ')+e.tests:t('البناء نجح','The build passed'):
        t('البناء فشل: ','The build failed: ')+(builds[e.detail??'']??e.detail??'')+(e.failed?' ('+e.failed+t(' من ',' of ')+e.tests+')':''),
      blocked:t('مقدرش يبدأها: ','Could not start: ')+because,failed:t('محاولة فشلت: ','An attempt failed: ')+because,
      pause:t('وقف: ','Paused: ')+(paused[e.reason??'']??e.reason),finish:t('كل المهام خلصت','All tasks are done')
    } as Record<string,string>)[e.kind]??e.kind
  }
  const entry=(e:Entry,i:number)=><li key={i}><time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>
    <span>{e.task&&<><bdi>{title(e.task)}</bdi><br/></>}<span dir="auto">{line(e)}</span></span></li>
  const latest=[...log].reverse()
  const mark=(task:string)=>{write(writing===task?'':task);say('');keep(false)}
  const correction=(task:string,folder:string)=>writing===task&&<form onSubmit={e=>{e.preventDefault();void send({action:'revise',task:task,folder:folder,note:note.replace(/\s+/g,' ').trim(),...(hold?{hold}:{})}).then(ok=>{if(ok)mark(task)})}}>
      <label>{t('عايز إيه يتغيّر؟','What should change?')}<textarea dir="auto" maxLength={500} rows={3} value={note} data-testid={'ask-note-'+task} onChange={e=>say(e.target.value)}/></label>
      <label className="worker-choice"><input type="checkbox" data-testid={'ask-hold-'+task} checked={hold} onChange={e=>keep(e.target.checked)}/><span>{t('ده شغل حساس، ماترفعوش ولا تعتمده من غيري','This is sensitive. Do not upload or accept it without me')}</span></label>
      <button className="primary" disabled={busy||!note.trim()} data-testid={'ask-send-'+task}>{t('ابعت التعديل','Send the change')}</button>
    </form>
  const reasons:Record<string,string>={
    '400':t('الكلام فيه حاجة شكلها سر أو مفتاح، أو أطول من المسموح.','The text holds something that looks like a secret or key, or it is too long.'),
    '401':t('جلستك خلصت. ادخل بكود جديد.','Your session ended. Sign in with a new code.'),
    '409':t('الوضع اتغيّر من وقت ما فتحت الشاشة دي، فمفيش حاجة اتنفذت. الشاشة اتحدّثت، راجعها وجرّب تاني.','Something changed after you opened this screen, so nothing was done. The screen is up to date now. Check it, then try again.'),
    locked:t('فيه حفظ تاني شغال. استنى ثانية وجرّب تاني.','Another save is in progress. Wait a second, then try again.')}
  const trouble=(at='')=>refusal?.at===at&&<p className="alert" role="alert" data-testid="mandate-refused">{reasons[['403','412'].includes(refusal.code)?'409':refusal.code]??
    (/^\d{3}$/.test(refusal.code)?t('المكتب ما قدرش ينفذ ده. مفيش حاجة اتبعتت. جرّب تاني.','The Office could not do this. Nothing was sent. Try again.'):t('المكتب ما ردّش. اتأكد إنه شغال وجرّب تاني.','The Office did not answer. Check that it is running, then try again.'))}</p>
  const by=(who:string)=>items.filter(item=>tasks.some(x=>x.id===item.id&&x.status==='done'&&x.result?.startsWith(who+' accepted '+item.folder+' ')))
  const accepted=by('Orchestrator'),mine=by('Owner')
  type Item=Props['items'][number]
  // Written work that waits for a review or a correction. The owner may change it before more requests are spent on it.
  // While its maker is writing a new version there is nothing to change yet.
  const pending=items.filter(item=>tasks.some(x=>x.id===item.id&&x.status==='waiting'&&x.reason==='Review '+item.folder&&!now.some(row=>row.id===x.id&&row.owner===x.owner))&&
    ![...asks,...value.answers??[]].some(x=>x.task===item.id))
  const linked=!!hub.repo
  // Say plainly whether anything was built, so a review is never mistaken for a build.
  const build=(item:Item)=>coders.includes(tasks.find(x=>x.id===item.id)?.owner??'')&&<p className="mandate-build" data-testid={'build-'+item.id}><b>{t('بناء GitHub Actions:','GitHub Actions build:')}</b> {
    item.ci==='passed'?item.ciLoose==='commit'?t('نجح، بس على commit مش متسجل عند المكتب.','passed, but on a commit that the Office has no record of.'):item.ciLoose?t('نجح، بس بفحص مكتوب بره المكتب.','passed, with a check from outside the Office.'):item.ciRan?t('نجح للنسخة دي، ومعاه اختبارات القبول.','passed for this revision, with its acceptance tests.'):t('نجح للنسخة دي. الصفحة اتفتحت بس، من غير اختبارات قبول.','passed for this revision. It only opened the page, with no acceptance tests.'):item.ci==='failed'?t('فشل للنسخة دي.','failed for this revision.'):item.ci?t('لسه ما خلصش.','not finished yet.'):
    linked?t('متعملش. النسخة دي ما اترفعتش.','none. This revision was not published.'):t('متعملش. المشروع مش مربوط بمستودع GitHub.','none. This project is not linked to a GitHub repository.')}
    {!item.ciLink&&value.uploads?.[item.folder]&&<> <a href={value.uploads[item.folder]} target="_blank" rel="noopener noreferrer">{t('النسخة على GitHub','The revision on GitHub')} ↗</a></>}
    {item.ciLink&&<> <a href={item.ciLink} target="_blank" rel="noopener noreferrer">GitHub Actions ↗</a></>}</p>
  // The build on GitHub has run these acceptance tests on this version. Its answer replaces the one of this computer.
  const judged=(item:Item)=>!!item.ciRan&&(item.ci==='passed'||!!item.ciFailed?.length)
  const summary=(item:Item,asking=false,pending=false)=><TriedSummary item={item} t={t} asking={asking} failed={!pending&&judged(item)?item.ciFailed?.length??0:undefined}/>
  const proof=(item:Item,pending?:Check[])=>{
    const ran=!pending&&judged(item),same=(c:Check)=>JSON.stringify([c.page,c.steps])
    // The list that waits for an upload is shown exactly as it will be sent, with what this computer already knows about it.
    const list=ran?item.tests:pending?.map(c=>({...item.proof?.find(x=>same(x)===same(c)),...c}))??item.proof??item.checks
    return !!list?.length&&<Checks id={item.id} list={list} built={ran?item.ci==='passed'?'passed':'failed':undefined} failed={item.ciFailed} open={!!pending} t={t}/>
  }
  // The Office writes some points of the tester's list itself, one to a line.
  const words=(v:Vote)=>v.provider==='owner'&&v.role!=='owner'?v.finding.replace(/^The owner accepts this report over the remark: /,''):!['tester','coordinator'].includes(v.role)?v.finding:v.finding.split('\n').map(line=>line.replace(/^(\d+\. )?([^]*)$/,(_,no='',text)=>no+finding(text,t))).join('\n')
  const opinions=(votes:Vote[])=>votes.map(v=><p key={v.role} className="mandate-vote" data-verdict={v.verdict}><b>{name(v.role)}{vendor(v.provider)&&<> · <bdi>{vendor(v.provider)}</bdi></>}: {v.provider==='owner'&&v.role!=='owner'?t('إنت عدّيت الملاحظة دي','you passed over this remark'):v.verdict==='approve'?t('موافق','approves'):t('طلب تعديل','asked for changes')}</b> <span dir="auto">{words(v)}</span></p>)
  // The owner may close a report over a remark that changes nothing for them, instead of paying for another round.
  const overrule=(item?:Item)=>item?.remark&&<button disabled={busy} data-testid={'overrule-'+item.id} onClick={()=>send({action:'known',task:item.id,folder:item.folder})}>{t('اقبل التقرير زي ما هو','Accept the report as it is')}</button>
  const reviewed=(item:Item)=>item.votes.some(v=>v.role!=='owner')&&<p><b>{t('راجعها:','Reviewed by:')}</b> {item.votes.filter(v=>v.role!=='owner').map(v=>name(v.role)+(vendor(v.provider)?' ('+vendor(v.provider)+')':'')).join('، ')}</p>
  const sheet=(item?:Item)=>item?.files.findIndex(f=>/\.html?$/i.test(f))??-1
  const tryButton=(item?:Item,id='ask-preview-'+item?.id)=>item&&sheet(item)>=0&&<button aria-expanded={showing===item.folder} data-testid={id} onClick={()=>display(showing===item.folder?'':item.folder)}>{showing===item.folder?t('اقفل المعاينة','Close the preview'):t('جرّب الصفحة','Try the page')}</button>
  const trial=(item?:Item,report=true)=>item&&showing===item.folder&&<PagePreview key={item.folder} name={item.files[sheet(item)]!} t={t} load={()=>page(item.id,item.folder,sheet(item))}
    onIssue={report?text=>{write(item.id);say(text)}:undefined}/>
  const seen=(item?:Item)=>item&&!!item.pictures?.length&&<Pictures key={item.folder} list={item.pictures} load={()=>pictures(item.id,item.folder)} t={t} name={title(item.id)} like={(label,note)=>like(item.id,item.folder,label,note)}/>
  // Earlier versions stay on this computer. Going back swaps them, so nothing is lost.
  const older=(item?:Item)=>item&&!!item.versions?.length&&<details className="mandate-versions" data-testid={'versions-'+item.id}><summary>{t('النسخ السابقة','Earlier versions')} ({item.versions.length})</summary>
    <p>{t('لو نسخة قديمة عاجباك أكتر، ارجعلها. النسخة الحالية هتفضل محفوظة هنا.','If you prefer an earlier version, go back to it. The current one stays saved here.')}
      {tasks.some(x=>x.after?.includes(item.id)&&items.some(e=>e.id===x.id))&&<> {t('المهام اللي اتبنت على النسخة الحالية هتتعدّل وتتراجع تاني، وده بيستهلك طلبات.','Tasks built on the current version are revised and reviewed again, which uses requests.')}</>}</p>
    {item.versions.map((v,i)=>{
      const past={...item,...v,versions:undefined},when=new Date(v.at).toLocaleString(t('ar-EG','en-GB'),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
      return <section key={v.folder} aria-label={t('نسخة ','Version from ')+when} data-testid={'version-'+item.id+'-'+i}>
        <strong>{t('نسخة ','Version from ')}<time dateTime={new Date(v.at).toISOString()}>{when}</time></strong>
        {reviewed(past)}
        {!v.ready&&<p>{t('محتاجة مراجعة جديدة قبل ما تعتمدها، وده بيستهلك طلب أو أكتر.','It needs a new review before you can accept it, which uses at least one request.')}</p>}
        {seen(past)}
        <div className="mandate-row">{tryButton(past,'version-preview-'+item.id+'-'+i)}<button disabled={busy} data-testid={'version-use-'+item.id+'-'+i} onClick={()=>send({action:'restore',task:item.id,folder:item.folder,version:v.folder})}>{t('ارجع للنسخة دي','Go back to this version')}</button></div>
        {trial(past,false)}
      </section>})}</details>
  const effort=(item?:Item)=>item?.workshop&&item.effort&&<p className="mandate-build" data-testid={'effort-'+item.id}><b>{t('الورشة:','Workshop:')}</b> {t('طلبات آخر نسخة ','requests for this revision ')}<bdi>{item.effort.requests}</bdi>{t('، وخطوات ',', steps ')}<bdi>{item.effort.turns}</bdi>
    {!item.pictures?.length&&item.files.some(f=>/\.html?$/i.test(f))&&t('. الصفحة ما اتصورتش، فمحدش شاف شكلها.','. No picture was taken, so nobody saw how the page looks.')}</p>
  const left=tasks.some(x=>x.status!=='done')
  // The card that was pressed may be gone after the update. The explanation is not.
  const lost=!!refusal?.at&&![...asks.map(x=>x.task),...[...pending,...accepted,...mine].map(x=>x.id)].includes(refusal.at)
  const elsewhere=t('المكتب شغال على حاجة تانية دلوقتي. المشروع ده هيبدأ لوحده لما تخلص أو تستنى قرارك.','The Office is working on something else now. This project starts by itself when that ends or waits for you.')
  const fresh=state==='none'||state==='paused'&&value.reason==='expired'||state==='finished'&&left

  if(fresh)return !left?null:<section className="mandate" data-testid="mandate" data-state="none">
    <h3>{t('سيب المنسق يكمّل المشروع','Let the orchestrator run this project')}</h3>
    <p>{value.reason==='expired'?paused.expired:t('توافق مرة واحدة، وهو يوزّع الشغل ويراجعه ويصلّحه، ويرجعلك في القرارات المهمة بس.','Approve once. It assigns, reviews and fixes the work, and returns to you only for important decisions.')}</p>
    <dl>
      <div><dt>{t('يقرر لوحده','It decides')}</dt><dd>{t('الترتيب والموظف والموديل، والمراجعة، وترجيع عيوب الاختبار للمبرمج، وقبول المستندات اللي مراجع مستقل وافق عليها.','Order, employee and model, reviews, returning test defects to the developer, and accepting documents that an independent reviewer approved.')}</dd></div>
      <div><dt>{t('يرجعلك فيه','It asks you')}</dt><dd>{t('شكل الصفحات والتصميم، واختيار التقنية، والأمان والصلاحيات والدفع والبيانات، والكود اللي مالوش بناء ناجح.','How pages look, technology, security, access, payments and data, and code without a passing build.')}</dd></div>
      <div><dt>{t('ميعملوش أبدًا','It never')}</dt><dd>{terms.github==='off'?t('رفع أو دمج أو نشر أو حذف أو صرف، ولا يبعت لبوت مشترك.','Pushes, merges, deploys, deletes, spends, or sends to a shared bot.'):
        t('دمج أو نشر أو حذف أو صرف، ولا يرفع لأي مكان غير المستودع الخاص ده، ولا يبعت لبوت مشترك.','Merges, deploys, deletes, spends, uploads anywhere except this private repository, or sends to a shared bot.')}</dd></div>
    </dl>
    {value.offer.short&&able&&bench&&<p data-testid="mandate-short">{t('الشغل ده ماشي على الطريق القصير: مبرمج واحد يعمل الصفحة، والمكتب يجربها من غير طلبات، ومختبر مستقل واحد يراجعها. حوالي 3 طلبات، و2 كمان لو احتاجت تصليح.','This work takes the short path: one developer makes the page, the Office tries it without requests, and one independent tester reviews it. About 3 requests, and 2 more if it needs a correction.')}</p>}
    <div className="mandate-form">
      <label>{t('أقصى عدد طلبات','Request limit')}<select data-testid="mandate-limit" value={requests} onChange={e=>limit(Number(e.target.value))}>{amounts}</select></label>
      <label className="worker-choice"><input type="checkbox" data-testid="mandate-workshop" checked={able&&bench} disabled={!able} onChange={e=>arrange(e.target.checked)}/>{t('ورشة: المصمم والمبرمجين يكتبوا ملفات حقيقية ويشوفوا صور الصفحة ويحسّنوها. جودة أعلى واستهلاك أكبر من اشتراكك.','Workshop: the designer and developers write real files, see pictures of the page and improve it. Better quality, and it uses more of your plan.')}</label>
      {able?bench&&<small>{t('Claude بيكتب جوه فولدر المهمة في المشروع بس، من غير أوامر ولا إنترنت. المكتب بيتأكد من ده على جهازك قبل ما يبدأ. لو المشروع ليه مواد، Claude هيقراها، ولو اخترت شغل عاجبك، هيشوف صوره. كل شغل المشروع ومراجعاته هيبقى عنده.','Claude writes only inside the task folder of this project, with no commands and no internet. The Office checks this on your computer before it starts. If the project has source material, Claude reads it and does all the work and reviews of this project. It also sees the pictures of any work you like that the project uses.')}</small>:
        <small role="alert" data-testid="mandate-workshop-off">{value.offer.workshop==='program'?t('برنامج Claude Code على جهازك ما نجحش في اختبار إنه يفضل جوه الفولدر، فالورشة مقفولة. حدّثه وافتح المكتب تاني.','Claude Code on this computer did not pass the check that it stays inside its folder, so the workshop is off. Update it, then restart the Office.'):t('الورشة محتاجة Chrome أو Edge على الجهاز عشان تصوّر الصفحات.','The workshop needs Chrome or Edge on this computer to photograph pages.')}</small>}
      <label className="worker-choice"><input type="checkbox" data-testid="mandate-google" checked={antigravity} onChange={e=>google(e.target.checked)}/>{t('استخدم Antigravity مع Claude لو متوصل: بيكتب المستندات وخطوات الاختبار وبيراجع. الشغل اللي فيه بيانات خاصة أو دخول أو دفع بيفضل مع Claude بس.','Use Antigravity with Claude when connected. It writes documents and test steps, and reviews. Work with private data, sign-in or payments stays with Claude.')}</label>
      <label className="worker-choice"><input type="checkbox" data-testid="mandate-opus" checked={opus} onChange={e=>strong(e.target.checked)}/>{t('استخدم Opus للتصميم والقرارات والجزء الصعب، ولمراجعة شغل Sonnet، ولو التصليح ما نفعش. باقي التنفيذ مع Sonnet. بيستهلك أكتر من اشتراكك.','Use Opus for design, decisions and the hard part, to review the work of Sonnet, and when a correction fails. Sonnet builds the rest. It uses more of your plan.')}</label>
      {value.offer.local.length>0&&<label>{t('مين يكتب المستندات والاختبارات العادية','Who writes ordinary documents and tests')}<select data-testid="mandate-local" value={own} onChange={e=>helper(e.target.value)}>
        <option value="">{t('المزوّدين المتصلين','The connected providers')}</option>{value.offer.local.map(id=><option key={id} value={id}>{id.slice(6)}{value.offer.cloud.includes(id)?t(' (على سيرفرات برا جهازك)',' (runs outside this computer)'):''}</option>)}</select></label>}
      {hub.mode==='off'?<p>{t('الكود هيتراجع بالقراءة بس. عشان يتبني ويتجرّب تلقائي، اربط GitHub من الإعدادات الأول.','Code is only read by reviewers. To build and test it automatically, connect GitHub in Settings first.')}</p>:uploadFields}
    </div>
    {value.closing?<p role="status">{t('فيه طلب للمشروع ده لسه شغال. أول ما يخلص تقدر تبدأ.','A request of this project is still running. You can start when it ends.')}</p>:occupied&&<p role="status" data-testid="mandate-elsewhere">{elsewhere}</p>}
    {trouble()}
    <button className="primary" data-testid="mandate-start" disabled={busy||value.closing} onClick={()=>send({action:'start',requests,antigravity,opus,workshop:able&&bench,local:own,...terms,scope:value.offer.scope,consent:true})}>
      {t('موافق، ابدأ','Approve and start')}</button>
    <small>{t('الموافقة لمدة ','Valid for ')}{value.offer.days}{t(' أيام، للمشروع ده بمهامه الحالية بس. تقدر توقفه في أي وقت.',' days, for this project and its current tasks only. Stop it at any time.')}</small>
  </section>

  const phase=state==='finished'?t('المشروع خلص','The project is finished'):state==='paused'?t('المنسق متوقف','The orchestrator is paused'):
    value.turn&&value.phase==='working'?t('مستني دوره','Waiting for its turn'):value.phase==='owner'?t('مستني قرارك','Waiting for your decision'):value.phase==='building'?t('مستني نتيجة البناء','Waiting for the build'):t('المنسق شغال','The orchestrator is working')
  return <section className="mandate" data-testid="mandate" data-state={state} data-phase={value.phase}>
    <div className="mandate-head">
      <h3 role="status">{phase}</h3>
      {state==='active'&&<button disabled={busy} data-testid="mandate-stop" onClick={()=>send({action:'stop'})}>{t('وقّف المنسق','Stop the orchestrator')}</button>}
    </div>
    {trouble()}{lost&&trouble(refusal!.at)}
    {value.turn&&value.phase==='working'&&<p data-testid="mandate-elsewhere">{elsewhere}</p>}
    <label className="mandate-meter">{t('الطلبات','Requests')} <bdi>{used} / {cap}</bdi><progress max={cap||1} value={used}/></label>
    {now.length>0&&state==='active'&&<ul className="mandate-now" aria-live="polite" data-testid="mandate-now">{now.map((row,i)=><li key={i}>
      <b>{name(row.owner)}</b>{vendor(row.provider)&&<> · <bdi>{vendor(row.provider)}</bdi></>} · <bdi>{row.last?t('المشروع كله','The whole project'):row.title}</bdi>
      {row.step&&<small>{row.step.act==='look'?t('المكتب بيفتح الصفحة ويصوّرها.','The Office is opening the page and taking pictures.'):row.step.round===1?t('بيكتب الملفات في الورشة. ده بياخد دقايق.','Writing files in the workshop. This takes minutes.'):t('شاف النتيجة وبيحسّنها. جولة ','Saw the result and is improving it. Round ')+row.step.round+'.'}</small>}
    </li>)}</ul>}
    {value.last&&state==='finished'&&<p data-testid="mandate-last">{value.last.unread?t('⚠️ محدش قرا المشروع كله مع بعض. كل جزء اتراجع لوحده بس. السبب في السجل.','⚠️ Nobody read the whole project together. Each part was only reviewed alone. The log says why.'):value.last.left?t('مراجع واحد قرا المشروع كله مع بعض، وإنت قبلت ملاحظاته زي ما هي: ','One reviewer read the whole project together, and you accepted these remarks as they are: ')+value.last.left:t('مراجع واحد قرا المشروع كله مع بعض، ومفيش أجزاء مش متفقة.','One reviewer read the whole project together and found no parts that disagree.')}</p>}
    {state==='paused'&&<div className="mandate-pause"><p>{value.closing&&value.reason==='owner'?t('إنت وقفته.','You stopped it.'):paused[value.reason??'']??value.reason}{value.closing&&<> {t('فيه شغل للمشروع ده لسه بيخلص، وبعده تقدر تكمّل.','Some work of this project is still ending. You can continue after it.')}</>}</p>
      {used>=cap?<div className="mandate-row"><select aria-label={t('طلبات إضافية','More requests')} value={extra} data-testid="mandate-extra" onChange={e=>add(Number(e.target.value))}>{[1,2,3,4,6,10,20,30].map(n=><option key={n} value={n}>{n}</option>)}</select>
        <button className="primary" disabled={busy} data-testid="mandate-extend" onClick={()=>send({action:'extend',requests:extra})}>{t('زوّد الطلبات','Add requests')}</button></div>:
        <button className="primary" disabled={busy||value.closing} data-testid="mandate-resume" onClick={()=>send({action:'resume',scope:value.offer.scope})}>{t('موافق، كمّل','Approve and continue')}</button>}
      {!value.closing&&occupied&&used<cap&&<p role="status" data-testid="mandate-elsewhere">{elsewhere}</p>}
    </div>}
    {hub.mode!=='off'&&<details className="mandate-hub" data-testid="mandate-hub"><summary>GitHub: {uploads[value.github??'off']}{hub.repo&&<> · <bdi>{shortName(hub.repo)}</bdi></>}</summary>
      <div className="mandate-form">{uploadFields}</div>
      <div className="mandate-row"><button disabled={busy||terms.github===(value.github??'off')&&(terms.github==='off'||terms.repo===value.repo)} data-testid="mandate-hub-save" onClick={()=>send({action:'github',...terms})}>{t('احفظ الاختيار','Save this choice')}</button>
        {hub.repo&&<a href={hub.repo} target="_blank" rel="noopener noreferrer">{t('افتح المستودع','Open the repository')} ↗</a>}</div></details>}
    {asks.length>0&&<div className="mandate-asks">
      <h4>{t('محتاج قرارك في','Your decision is needed on')} {asks.length}</h4>
      {asks.map(ask=>{
        const item=items.find(e=>e.id===ask.task)
        const [head,reason]=(ask.kind==='code'&&item?.ciLoose?item.ciLoose==='commit'?changed:outside:undefined)??(wasTried(item)?ran[ask.kind]:undefined)??why[ask.kind]??[ask.kind,'']
        const votes=item?.votes??[]
        const settled=decisions.includes(ask.kind)
        const again=['uncertain','stuck'].includes(ask.kind)&&(!ask.folder||ask.detail==='repeat')
        return <article key={ask.task} data-testid={'ask-'+ask.task} data-kind={ask.kind}>
          <strong><bdi>{title(ask.task)}</bdi></strong>
          <p>{head}. {reason}{ask.kind==='stuck'&&ask.detail&&<> ({failed[ask.detail]??(item?.ci==='failed'?t('البناء فشل: ','The build failed: ')+(builds[ask.detail]??ask.detail):unreadable)})</>}{ask.kind==='publish'&&(ask.detail?refused[ask.detail]??refused.github:t('وافق على رفع النسخة دي عشان تتبني.','Approve this upload to build it.'))}{ask.kind==='held'&&ask.detail&&<> <bdi>({ask.detail})</bdi></>}</p>
          {item?.ciLoose&&ask.kind!=='code'&&<p data-testid={'loose-'+ask.task}><b>{(item.ciLoose==='commit'?changed:outside)[0]}.</b> {(item.ciLoose==='commit'?changed:outside)[1]}</p>}
          {item&&summary(item,true,!!ask.tests)}
          {opinions(votes)}
          {settled&&!['code','unproven','remarks'].includes(ask.kind)&&votes.length>0&&<p><b>{t('رأي المنسق:','Recommendation:')}</b> {t('اعتمدها لو الاختيار مناسب ليك. الفريق هيكمّل عليها.','accept it if the choice suits you. The team then builds on it.')}</p>}
          {ask.defects&&<ol className="mandate-defects" data-testid={'defects-'+ask.task}>{ask.defects.map((text,i)=><li key={i} dir="auto">{finding(text,t)}</li>)}</ol>}
          {['design','look','code','publish','stuck','unproven','remarks','sensitive'].includes(ask.kind)&&<>{effort(item)}{seen(item)}</>}
          {item&&(ask.kind==='code'||ask.kind==='publish'||ask.publish||ask.retest||item.ciLoose)&&build(item)}
          {ask.unrun&&ask.kind!=='unproven'&&<p>{t('اختبارات القبول دي ما اتشغلتش على GitHub للنسخة دي.','These acceptance tests did not run on GitHub for this revision.')}</p>}
          {item&&proof(item,ask.tests)}
          {item&&(ask.publish||ask.kind==='publish')&&<p>{t('هيترفع لـ ','Uploads to ')}<bdi>{shortName(hub.repo)||hub.account+'/'+(value.repo||hub.name)}</bdi>: <bdi>{item.files.join(', ')}</bdi></p>}
          <div className="mandate-row">
            {ask.kind==='defects'&&<>{ask.fixable&&<button className="primary" disabled={busy} data-testid={'ask-fix-'+ask.task} onClick={()=>send({action:'fix',task:ask.task,folder:ask.folder})}>{t('صلّحها','Fix them')}</button>}
              <button disabled={busy} data-testid={'ask-known-'+ask.task} onClick={()=>send({action:'known',task:ask.task,folder:ask.folder})}>{t('اقبلها زي ما هي','Accept as they are')}</button></>}
            {ask.kind==='parts'&&<>{ask.fixable&&<button className="primary" disabled={busy} data-testid={'ask-mend-'+ask.task} onClick={()=>send({action:'mend',task:ask.task,folder:ask.folder,set:ask.set})}>{t('صلّحها','Fix them')}</button>}
              <button disabled={busy} data-testid={'ask-leave-'+ask.task} onClick={()=>send({action:'leave',task:ask.task,folder:ask.folder,set:ask.set})}>{t('اقبلها زي ما هي','Accept as they are')}</button></>}
            {(ask.publish||ask.kind==='publish')&&<button className={ask.kind==='publish'?'primary':undefined} disabled={busy} data-testid={'ask-publish-'+ask.task} onClick={()=>send({action:'publish',task:ask.task,folder:ask.folder,checks:ask.checks??''})}>{ask.detail?t('جرّب الرفع تاني','Try the upload again'):t('ارفعها وابنيها','Upload and build it')}</button>}
            {ask.kind==='build'&&(ask.rebuild||value.uploads?.[ask.folder])&&<button disabled={busy} data-testid={'ask-publish-'+ask.task} onClick={()=>send({action:'publish',task:ask.task,folder:ask.folder,checks:ask.checks??''})}>{t('شوف البناء تاني','Check the build again')}</button>}
            {ask.kind==='publish'&&!item?.ci&&<button disabled={busy} data-testid={'ask-accept-'+ask.task} onClick={()=>send({action:'accept',task:ask.task,folder:ask.folder})}>{t('اعتمدها من غير بناء','Accept without a build')}</button>}
            {['design','look','code','publish','stuck','unproven','remarks'].includes(ask.kind)&&tryButton(item)}
            {settled&&<button className="primary" disabled={busy} data-testid={'ask-accept-'+ask.task} onClick={()=>send({action:'accept',task:ask.task,folder:ask.folder})}>{t('اعتمدها','Accept')}</button>}
            {(ask.investigate||ask.kind==='doubt')&&<button className={ask.kind==='doubt'?'primary':undefined} disabled={busy} data-testid={'ask-investigate-'+ask.task} onClick={()=>send({action:'investigate',task:ask.task,folder:ask.folder})}>{ask.kind==='doubt'?t('ابدأ التحقيق','Start the investigation'):t('افتح مهمة تحقيق','Open an investigation')}</button>}
            {ask.kind==='doubt'&&!ask.folder&&<button disabled={busy} data-testid={'ask-drop-'+ask.task} onClick={()=>send({action:'drop',task:ask.task,folder:''})}>{t('مش محتاجها، اقفلها','Not needed, close it')}</button>}
            {ask.retest&&<button disabled={busy} data-testid={'ask-retest-'+ask.task} onClick={()=>send({action:'retest',task:ask.task,folder:ask.folder})}>{t('الاختبار نفسه غلط','The test itself is wrong')}</button>}
            {ask.kind==='stuck'&&overrule(item)}
            {again&&<button className="primary" disabled={busy} data-testid={'ask-retry-'+ask.task} onClick={()=>send({action:'retry',task:ask.task})}>{t('جرّب تاني','Try again')}</button>}
            {ask.folder&&!['held','sql','doubt'].includes(ask.kind)&&<button disabled={busy} aria-expanded={writing===ask.task} data-testid={'ask-revise-'+ask.task} onClick={()=>mark(ask.task)}>{t('اطلب تعديل','Ask for a change')}</button>}
            {ask.folder&&<button data-testid={'ask-files-'+ask.task} onClick={()=>open(ask.task)}>{t('شوف الملفات','See the files')}</button>}
          </div>
          {['design','look','code','publish','stuck','unproven','remarks'].includes(ask.kind)&&trial(item)}
          {correction(ask.task,ask.folder)}
          {trouble(ask.task)}
          {older(item)}
        </article>
      })}
    </div>}
    {pending.length>0&&<details open={state==='paused'} data-testid="mandate-pending"><summary>{t('لسه ما اتعتمدتش','Not accepted yet')} ({pending.length})</summary>
      <div className="mandate-asks"><p>{state==='paused'?t('عايز تغيّر حاجة؟ اكتبها قبل ما تكمّل، والفريق هينفذها الأول.','Want something different? Write it before you continue, and the team does it first.'):t('عايز تغيّر حاجة؟ اكتبها دلوقتي، والفريق هينفذها بعد الشغل الجاري.','Want something different? Write it now, and the team does it after the current work.')}</p>
      {pending.map(item=><article key={item.id} data-settled="true" data-testid={'pending-'+item.id}>
        <strong><bdi>{title(item.id)}</bdi></strong>
        {opinions(item.votes)}
        <div className="mandate-row"><button disabled={busy} aria-expanded={writing===item.id} data-testid={'pending-revise-'+item.id} onClick={()=>mark(item.id)}>{t('اطلب تعديل','Ask for a change')}</button>{overrule(item)}
          <button data-testid={'pending-files-'+item.id} onClick={()=>open(item.id)}>{t('شوف الملفات','See the files')}</button></div>
        {item.remark&&<small>{t('اقرا ملاحظة المراجع الأول. لو مش فارقة معاك، اقبل التقرير زي ما هو من غير طلب جديد.','Read the remark of the reviewer first. If it does not matter to you, accept the report as it is, without another request.')}</small>}
        {correction(item.id,item.folder)}
        {trouble(item.id)}
      </article>)}</div></details>}
    {!!value.answers?.length&&<p role="status" data-testid="mandate-saved">{state!=='paused'?t('ردك اتسجل، وهيتطبق بعد الشغل الجاري.','Your answer is saved. It applies after the current work.'):
      value.closing?t('ردك اتسجل. هيتطبق أول ما الطلب الجاري يخلص، والفريق هيفضل واقف.','Your answer is saved. It applies when the current request ends, and the team stays paused.'):
      t('ردك اتسجل، وهيتطبق خلال ثواني.','Your answer is saved. It applies in a few seconds.')}</p>}
    {([['mandate-accepted',t('اعتمدها المنسق من غيرك','Accepted without you'),accepted],['mandate-own',t('اعتمدتها إنت','Accepted by you'),mine]] as [string,string,Item[]][]).map(([key,heading,list])=>list.length>0&&<details key={key} data-testid={key}><summary>{heading} ({list.length})</summary>
      <div className="mandate-asks">{list.map(item=><article key={item.id} data-settled="true">
        <strong><bdi>{title(item.id)}</bdi></strong>
        {reviewed(item)}
        {summary(item)}
        {effort(item)}{seen(item)}
        {build(item)}
        {proof(item)}
        <div className="mandate-row">{tryButton(item)}<button data-testid={'done-files-'+item.id} onClick={()=>open(item.id)}>{t('شوف الملفات','See the files')}</button>
          <button disabled={busy} aria-expanded={writing===item.id} data-testid={'done-revise-'+item.id} onClick={()=>mark(item.id)}>{t('اطلب تعديل','Ask for a change')}</button></div>
        {trial(item)}
        {writing===item.id&&<small>{t('المهام اللي اتبنت عليها هترجع تتراجع معاها، وده بيستهلك طلبات.','Tasks built on it are reviewed again too, which uses requests.')}</small>}
        {correction(item.id,item.folder)}
        {trouble(item.id)}
      </article>)}</div></details>)}
    {latest.length>0&&<><ol className="mandate-log" data-testid="mandate-latest">{latest.slice(0,1).map(entry)}</ol>
      {latest.length>1&&<details><summary>{t('سجل قرارات المنسق','Decision log')} ({latest.length})</summary>
        <ol className="mandate-log" data-testid="mandate-log" tabIndex={0} aria-label={t('سجل قرارات المنسق','Decision log')}>{latest.slice(1).map(entry)}</ol></details>}</>}
  </section>
}
