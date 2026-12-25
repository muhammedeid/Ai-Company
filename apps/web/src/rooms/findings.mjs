// What the Office met when it used a page, in the owner's own words. The maker and the reviewers read the original line.
// A line that no rule knows is shown as it came, so nothing is ever hidden.
const thing='("[^]*?" \\([^()\\s]*\\)|[^\\s",]+)'
const rule=(source,say)=>[RegExp('^'+source.replaceAll('X',thing),'u'),say]
// Keeps a name or a value from turning the words around it.
export const apart=text=>'\u2068'+text+'\u2069'
// "Save" (button#save) is a name and a place in the code. The name is enough here.
const call=text=>{const name=/^"([^]*)" \([^()\s]*\)$/u.exec(text)?.[1];return name?'«'+apart(name)+'»':apart(text)}
const word=text=>'«'+apart(text.replace(/^"|"$/gu,''))+'»'

const starts=[
  rule('filling the fields and pressing X',m=>'بعد ملء الخانات والضغط على '+call(m[1])),
  rule('filling the fields',()=>'بعد ملء الخانات'),
  rule('typing nothing in X and pressing X',m=>'لما الخانة '+call(m[1])+' تتساب فاضية وتضغط على '+call(m[2])),
  rule('typing nothing in X',m=>'لما الخانة '+call(m[1])+' تتساب فاضية'),
  rule('typing a very long word in X and pressing X',m=>'لما تكتب كلمة طويلة جدًا في '+call(m[1])+' وتضغط على '+call(m[2])),
  rule('typing a very long word in X',m=>'لما تكتب كلمة طويلة جدًا في '+call(m[1])),
  rule('typing ("[^"]*") in X and pressing X',m=>'لما تكتب '+word(m[1])+' في '+call(m[2])+' وتضغط على '+call(m[3])),
  rule('typing ("[^"]*") in X',m=>'لما تكتب '+word(m[1])+' في '+call(m[2])),
  rule('pressing X',m=>'لما تضغط على '+call(m[1])),
  rule('using the keyboard on X',m=>'لما تستخدم '+call(m[1])+' بالكيبورد'),
  rule('moving with the Tab key',()=>'وإنت بتتنقل بزرار Tab'),
  rule('playing for some seconds',()=>'بعد كام ثانية لعب')
]
// What happens after one of those.
const events=[
  rule(': the form goes to an address[^]*',()=>'البيانات بتتبعت لعنوان مش موجود، فمفيش نتيجة بتظهر'),
  rule(' shows ("[^"]*") in X',m=>'بيظهر '+word(m[1])+' بدل نتيجة مفهومة ('+call(m[2])+')'),
  rule(' makes the page (\\d+)px wider[^]*',m=>'الصفحة بتبقى أعرض من الشاشة بـ'+apart(m[1])+' بكسل'),
  rule(' freezes the page',()=>'الصفحة بتقف وما بتردش')
]
const slips=[
  rule('script error: ([^]*)',m=>'خطأ برمجي: '+apart(m[1])),
  rule('console error: ([^]*)',m=>'الصفحة سجلت خطأ: '+apart(m[1])),
  rule('missing file: ([^]*?)(?:\\. Use a path[^]*)?$',m=>'ملف ناقص: '+apart(m[1])),
  rule('asks for an outside address, which never loads: ([^]*)',m=>'الصفحة بتطلب حاجة من برا المشروع ومش هتفتح: '+apart(m[1])),
  rule('blocked: ([^]*)',m=>'المتصفح منع حاجة في الصفحة: '+apart(m[1])),
  rule('a script does not run, because[^]*',()=>'الكود ما بيشتغلش')
]
const whole=[
  rule('X cannot be pressed, because ([^]+?)(?: lies over it)?$',m=>call(m[1])+' مش بيتضغط، لأن حاجة تانية فوقه ('+apart(m[2])+')'),
  rule('X works with a mouse only[^]*',m=>call(m[1])+' شغال بالماوس بس، والكيبورد ما بيوصلوش'),
  rule('the link X leads to[^]*',m=>'اللينك '+call(m[1])+' بيودّي لمكان مش موجود في الصفحة'),
  rule('X does nothing when it is pressed',m=>call(m[1])+' ما بيعملش حاجة لما تضغط عليه'),
  rule('X says that it opens something[^]*',m=>call(m[1])+' المفروض يفتح حاجة، ومفيش حاجة بتظهر'),
  rule('X cannot be reached with the keyboard',m=>'الكيبورد ما بيوصلش لـ'+call(m[1])),
  rule('X does not react to the Enter or Space key',m=>call(m[1])+' ما بيشتغلش بزرار Enter أو المسافة'),
  rule('the keyboard cannot leave X',m=>'الكيبورد بيعلق عند '+call(m[1])+' وما بيخرجش منه'),
  rule('with reduced motion these words never appear: ([^]*)',m=>'لو الحركة مقفولة من إعدادات الجهاز، الكلام ده ما بيظهرش: '+apart(m[1])),
  rule('the page shows ("[^"]*") in ([^]+?)(?: before anybody uses it)?$',m=>'بيظهر '+word(m[1])+' في الصفحة من قبل ما حد يستخدمها ('+apart(m[2])+')'),
  rule('the page freezes while it opens[^]*',()=>'الصفحة بتقف وهي بتفتح، فمفيش حاجة بتظهر'),
  rule('the page is empty',()=>'الصفحة فاضية'),
  rule('the page is (\\d+)px wider than the screen because of ([^]*)',m=>'الصفحة أعرض من الشاشة بـ'+apart(m[1])+' بكسل ('+apart(m[2])+')'),
  rule('picture does not load: ([^]*)',m=>'صورة مش بتفتح: '+apart(m[1])),
  rule('something is wrong here\\. Its words[^]*',()=>'فيه حاجة غلط هنا. كلامها شبه بيانات دخول، فما اتكتبش'),
  ...slips
]
const find=(rules,text)=>{for(const [pattern,say] of rules){const m=pattern.exec(text);if(m)return [say(m),text.slice(m[0].length)]}}
function arabic(text){
  const disk=/^opened from disk, without a server: ([^]*)$/u.exec(text)
  if(disk)return 'لو فتحتها كملف من غير سيرفر: '+(find(slips,disk[1])?.[0]??apart(disk[1]))
  const start=find(starts,text)
  if(start){
    const event=find(events,start[1])?.[0]??(start[1].startsWith(': ')?find(slips,start[1].slice(2))?.[0]:'')
    if(event)return start[0]+': '+event
  }
  return find(whole,text)?.[0]
}

const places={desktop:['على الكمبيوتر','on a computer'],phone:['على الموبايل','on a phone']}
// `many` says that the delivery has several pages, so the page is named too.
export function finding(line,t,many=false){
  if(line.startsWith('The session that wrote these files ended'))return t('الموظف ما لحقش يكمّل الملفات دي. قارنها بالمطلوب قبل ما تعتمدها.','The session that made these files ended early. Compare them with the task before you accept.')
  if(line.startsWith('Measured by the Office in a browser: '))return t('المكتب جرّب الصفحة، وفيه اختبارات قبول فشلت. التفاصيل تحت.','The Office tried the page and acceptance tests failed. See the details below.')
  const same=/^These files belong to another task of this project, and yours would replace them: ([^]*?)\. Use the file of the other task/u.exec(line)?.[1]
  if(same)return t('فيها ملفات بنفس اسم ملفات مهمة تانية، وكانت هتمسحها: ','It has files with the same names as those of another task, and would have replaced them: ')+apart(same)
  const other=/^(.+): another task \((T\d+)\) already delivers this path/u.exec(line)
  if(other)return t('الملف ده بيسلّمه حد تاني: ','Another task already delivers this file: ')+apart(other[1]+' ('+other[2]+')')
  // Written by an earlier Office, which read the code only.
  if(/^\S+\.html?: a script uses type="module"/iu.test(line))return t('لو فتحتها كملف من غير سيرفر: الكود ما بيشتغلش',line)
  // A tester's own point can look the same, so only the name of a page counts as one.
  const [,page,view,text]=/^(.+?\.html?) \((desktop|phone)\): ([^]*)$/iu.exec(line)??[]
  if(!text)return line
  const place=(many?apart(page)+t('، ',', '):'')+t(...places[view])
  return t(arabic(text)??apart(text),text)+' ('+place+')'
}

// Arabic counts one, two, a few and many in different ways.
const amount=(t,n,[one,two,few,many],[single,plural])=>t(n===1?one:n===2?two:n<11?n+' '+few:n+' '+many,n+' '+(n===1?single:plural))
const controls=['زرار واحد','زرارين','زراير','زرار'],fields=['خانة واحدة','خانتين','خانات','خانة'],stops=['مكان واحد','مكانين','أماكن','مكان'],tests=['اختبار واحد','اختبارين','اختبارات','اختبار']
export const things=(t,n)=>amount(t,n,['حاجة واحدة','حاجتين','حاجات','حاجة'],['point','points'])

// What was really done, as short facts. `unsure` names what is left for a person.
export function deeds({tried,proof=[]},t){
  const done=[],unsure=[],{desktop,phone,keyboard,disk,cut}=tried??{}
  if(desktop){
    const used=({controls:c,fields:f})=>[...(c?[t('ضغط على ','pressed ')+amount(t,c,controls,['control','controls'])]:[]),...(f?[t('ملأ ','filled ')+amount(t,f,fields,['field','fields'])]:[])].join(t(' و',' and '))||t('فتحها','opened it')
    const same=phone&&phone.controls===desktop.controls&&phone.fields===desktop.fields
    done.push(used(desktop).replace(/^[a-z]/,c=>c.toUpperCase())+t(' على الكمبيوتر',' on a computer screen')+(!phone?'':same?t(' وعلى الموبايل',' and on a phone screen'):t('، و',', and ')+used(phone)+t(' على الموبايل',' on a phone screen')))
    if(keyboard)done.push(t('اتنقل بالكيبورد بين ','Moved with the keyboard through ')+amount(t,keyboard,stops,['stop','stops']))
    if(disk)done.push(t('فتحها كملف من غير سيرفر','Opened it as a file, without a server'))
    if(tried.game?.length)done.push(t('شغّل اللعبة حوالي 10 ثواني وصوّرها','Started the game and photographed about 10 seconds of it'))
    const left=(desktop.left??0)+(phone?.left??0)
    if(left)unsure.push(amount(t,left,controls,['control','controls'])+t(' ما لحقش يجرّبهم',' it had no time for'))
    if(cut)unsure.push(t('جزء من التجربة ما كملش','a part of the trial that did not finish'))
  }
  const ran=proof.filter(c=>c.ran!==undefined),passed=ran.filter(c=>c.ran).length
  if(ran.length)done.push(t('اختبارات القبول: ','Acceptance tests: ')+(passed===ran.length?t('نجح ','')+amount(t,passed,tests,['test','tests'])+t('',' passed'):t('نجح '+apart(passed)+' من '+apart(ran.length),passed+' of '+ran.length+' passed')))
  if(ran.length<proof.length)unsure.push(amount(t,proof.length-ran.length,tests,['acceptance test','acceptance tests'])+t(' ما اتشغلش هنا',' that did not run here'))
  return {done,unsure}
}

// What a failed check met instead of the expected text.
export function met({sees,text=''},t){
  const value=t('«','“')+apart(text)+t('»','”')
  return {missing:()=>t('المكان ده ما كانش موجود في الصفحة','this place was not on the page'),hidden:()=>t('كان مخفي','it was hidden'),off:()=>t('كان مقفول','it was switched off'),
    kind:()=>t('ده مش مكان كتابة','nothing can be typed there'),options:()=>t('الاختيارات الموجودة: ','its options are: ')+apart(text),stuck:()=>t('الصفحة وقفت وما ردتش','the page stopped answering'),
    error:()=>t('الصفحة طلعت خطأ: ','the page reported an error: ')+apart(text),text:()=>text?t('كان ظاهر ','it showed ')+value:t('كان فاضي','it was empty')}[sees]?.()??''
}
