import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {path} from '../scripts/common.mjs'
import {deeds,finding,met,things} from '../apps/web/src/rooms/findings.mjs'
import {unfinished} from '../apps/api/src/workshop.mjs'
import {clashText} from '../apps/api/src/reviews.mjs'
import {measuredRule,withheld} from '../apps/api/src/workshop-rules.mjs'

const ar=text=>text,en=(_,text)=>text,plain=text=>text.replace(/[\u2066-\u2069]/g,'')
const load='"Load all: now" (button#load)',field='"Target" (input#target)'
// Every form of a line that camera.mjs, browser.mjs and visitor.mjs can write.
const lines={
  [`pressing ${load}: script error: ReferenceError: x is not defined`]:'لما تضغط على «Load all: now»: خطأ برمجي: ReferenceError: x is not defined',
  [`pressing ${load}: console error: failed`]:'لما تضغط على «Load all: now»: الصفحة سجلت خطأ: failed',
  [`pressing ${load}: missing file: a.json`]:'لما تضغط على «Load all: now»: ملف ناقص: a.json',
  [`pressing ${load}: blocked: Refused to connect`]:'لما تضغط على «Load all: now»: المتصفح منع حاجة في الصفحة: Refused to connect',
  [`filling the fields and pressing ${load}: the form goes to an address that this delivery does not have. Handle it in the page and show the result`]:'بعد ملء الخانات والضغط على «Load all: now»: البيانات بتتبعت لعنوان مش موجود، فمفيش نتيجة بتظهر',
  'filling the fields shows "NaN" in p#out':'بعد ملء الخانات: بيظهر «NaN» بدل نتيجة مفهومة (p#out)',
  [`typing "0" in ${field} and pressing ${load} shows "Infinity" in p#out`]:'لما تكتب «0» في «Target» وتضغط على «Load all: now»: بيظهر «Infinity» بدل نتيجة مفهومة (p#out)',
  [`typing "0" in ${field} shows "Infinity" in p#out`]:'لما تكتب «0» في «Target»: بيظهر «Infinity» بدل نتيجة مفهومة (p#out)',
  [`typing nothing in ${field} and pressing button#go shows "undefined" in p#out`]:'لما الخانة «Target» تتساب فاضية وتضغط على button#go: بيظهر «undefined» بدل نتيجة مفهومة (p#out)',
  [`typing nothing in ${field} freezes the page`]:'لما الخانة «Target» تتساب فاضية: الصفحة بتقف وما بتردش',
  [`typing a very long word in ${field} and pressing ${load} makes the page 30px wider than the screen because of p#out`]:'لما تكتب كلمة طويلة جدًا في «Target» وتضغط على «Load all: now»: الصفحة بتبقى أعرض من الشاشة بـ30 بكسل',
  [`typing a very long word in ${field} makes the page 30px wider than the screen because of its content`]:'لما تكتب كلمة طويلة جدًا في «Target»: الصفحة بتبقى أعرض من الشاشة بـ30 بكسل',
  [`using the keyboard on ${load} freezes the page`]:'لما تستخدم «Load all: now» بالكيبورد: الصفحة بتقف وما بتردش',
  'playing for some seconds: script error: x':'بعد كام ثانية لعب: خطأ برمجي: x',
  'playing for some seconds freezes the page':'بعد كام ثانية لعب: الصفحة بتقف وما بتردش',
  'moving with the Tab key: script error: x':'وإنت بتتنقل بزرار Tab: خطأ برمجي: x',
  [`${load} cannot be pressed, because div.veil lies over it`]:'«Load all: now» مش بيتضغط، لأن حاجة تانية فوقه (div.veil)',
  [`${load} works with a mouse only. It is not a button or a link, so a keyboard cannot reach it`]:'«Load all: now» شغال بالماوس بس، والكيبورد ما بيوصلوش',
  'the link "Team" (a) leads to #nowhere, which is not on the page':'اللينك «Team» بيودّي لمكان مش موجود في الصفحة',
  [`${load} does nothing when it is pressed`]:'«Load all: now» ما بيعملش حاجة لما تضغط عليه',
  'button.menu says that it opens something, but nothing appears':'button.menu المفروض يفتح حاجة، ومفيش حاجة بتظهر',
  [`${load} cannot be reached with the keyboard`]:'الكيبورد ما بيوصلش لـ«Load all: now»',
  [`${load} does not react to the Enter or Space key`]:'«Load all: now» ما بيشتغلش بزرار Enter أو المسافة',
  [`the keyboard cannot leave ${field}`]:'الكيبورد بيعلق عند «Target» وما بيخرجش منه',
  'with reduced motion these words never appear: h2.reveal "Prices from ten"':'لو الحركة مقفولة من إعدادات الجهاز، الكلام ده ما بيظهرش: h2.reveal "Prices from ten"',
  'opened from disk, without a server: a script does not run, because Chrome refuses modules and local requests there. Load classic scripts with defer, in the order they need':'لو فتحتها كملف من غير سيرفر: الكود ما بيشتغلش',
  'opened from disk, without a server: missing file: /a.css. Use a path that starts from the page, without a slash at its beginning':'لو فتحتها كملف من غير سيرفر: ملف ناقص: /a.css',
  'the page shows "null" in p#sum before anybody uses it':'بيظهر «null» في الصفحة من قبل ما حد يستخدمها (p#sum)',
  'the page freezes while it opens, so nothing of it can be seen':'الصفحة بتقف وهي بتفتح، فمفيش حاجة بتظهر',
  'the page is empty':'الصفحة فاضية',
  'the page is 40px wider than the screen because of main, nav#top':'الصفحة أعرض من الشاشة بـ40 بكسل (main, nav#top)',
  'picture does not load: a.png':'صورة مش بتفتح: a.png',
  [withheld]:'فيه حاجة غلط هنا. كلامها شبه بيانات دخول، فما اتكتبش',
  'script error: x':'خطأ برمجي: x',
  'console error: x':'الصفحة سجلت خطأ: x',
  'missing file: a.css':'ملف ناقص: a.css',
  'asks for an outside address, which never loads: https://example.com/a.js':'الصفحة بتطلب حاجة من برا المشروع ومش هتفتح: https://example.com/a.js',
  'blocked: Refused to run':'المتصفح منع حاجة في الصفحة: Refused to run'
}

test('every line about a page has plain Arabic words, and its place comes last',()=>{
  for(const [line,said] of Object.entries(lines)){
    assert.equal(plain(finding('index.html (desktop): '+line,ar)),said+' (على الكمبيوتر)')
    assert.equal(plain(finding('web/a b.html (phone): '+line,ar,true)),said+' (web/a b.html، على الموبايل)')
    assert.equal(plain(finding('index.html (phone): '+line,en)),line+' (on a phone)')
  }
  // A new kind of message needs its words here and in findings.mjs.
  const count=(file,pattern)=>readFileSync(path('apps/api/src/'+file),'utf8').match(pattern).length
  assert.deepEqual([count('visitor.mjs',/\bonce\(/g),count('camera.mjs',/\breport\(/g),count('browser.mjs',/\bsay\(/g),count('player.mjs',/\bfault\(/g)],[13,4,6,2])
})

test('unknown words are shown as they came, and lines without a page explain themselves',()=>{
  assert.equal(plain(finding('index.html (desktop): something new',ar)),'something new (على الكمبيوتر)')
  assert.equal(finding('A note of an older Office',ar),'A note of an older Office')
  // Only the name of a page is taken as one. A tester's own point keeps every word.
  assert.equal(finding('Checkout (desktop): the total is wrong',ar),'Checkout (desktop): the total is wrong')
  assert.equal(finding('index.html: a script uses type="module", so it does not run when the page is opened from disk.',ar),'لو فتحتها كملف من غير سيرفر: الكود ما بيشتغلش')
  assert.match(finding(unfinished,ar),/ما لحقش يكمّل/)
  assert.match(finding(measuredRule(['x']),ar),/اختبارات قبول فشلت/)
  const same=clashText(['readme.md','api/run.js'],new Map([['readme.md','T001'],['api/run.js','T003']]))
  assert.equal(plain(finding(same,ar)),'فيها ملفات بنفس اسم ملفات مهمة تانية، وكانت هتمسحها: readme.md (T001), api/run.js (T003)')
  assert.match(plain(finding(same,en)),/^It has files with the same names[^]*readme\.md \(T001\), api\/run\.js \(T003\)$/)
  assert.equal(plain(finding('api/run.js: another task (T003) already delivers this path. Use its file and remove this one.',ar)),'الملف ده بيسلّمه حد تاني: api/run.js (T003)')
  // A line is cut at 280 characters, so its end may be missing.
  assert.match(plain(finding('index.html (desktop): "Order" (button) cannot be pressed, because div.veil lies o',ar)),/^«Order» مش بيتضغط/)
})

test('the owner reads what was done, and what still needs a person',()=>{
  const count=(controls,fields,left=0)=>({controls,fields,left}),say=(item,t=ar)=>{const {done,unsure}=deeds(item,t);return [done.map(plain),unsure.map(plain)]}
  assert.deepEqual(say({}),[[],[]])
  assert.deepEqual(say({tried:{desktop:count(11,3),phone:count(11,3),keyboard:12,disk:true}}),
    [['ضغط على 11 زرار وملأ 3 خانات على الكمبيوتر وعلى الموبايل','اتنقل بالكيبورد بين 12 مكان','فتحها كملف من غير سيرفر'],[]])
  assert.deepEqual(say({tried:{desktop:count(2,1,1),phone:count(1,0,4),keyboard:0},proof:[{ran:true},{ran:false},{}]}),
    [['ضغط على زرارين وملأ خانة واحدة على الكمبيوتر، وضغط على زرار واحد على الموبايل','اختبارات القبول: نجح 1 من 2'],['5 زراير ما لحقش يجرّبهم','اختبار واحد ما اتشغلش هنا']])
  assert.deepEqual(say({tried:{desktop:count(4,0),phone:count(4,0),keyboard:4,cut:true},proof:[{ran:true},{ran:true}]},en),
    [['Pressed 4 controls on a computer screen and on a phone screen','Moved with the keyboard through 4 stops','Acceptance tests: 2 tests passed'],['a part of the trial that did not finish']])
  // Nothing to press is no achievement. What was left out and what broke off are both told.
  assert.deepEqual(say({tried:{desktop:count(0,0),phone:count(0,0),keyboard:0}}),[['فتحها على الكمبيوتر وعلى الموبايل'],[]])
  assert.deepEqual(say({tried:{desktop:count(0,2),phone:count(3,2,1),keyboard:0,cut:true}},en),[['Filled 2 fields on a computer screen, and pressed 3 controls and filled 2 fields on a phone screen'],['1 control it had no time for','a part of the trial that did not finish']])
  assert.deepEqual([1,2,3,11].map(n=>things(ar,n)),['حاجة واحدة','حاجتين','3 حاجات','11 حاجة'])
  const results=['missing','hidden','off','kind','options','stuck','error','text'].map(sees=>met({sees,text:'5'},ar))
  assert.ok(results.every(text=>/[\u0600-\u06ff]/.test(text))&&new Set(results).size===8,results.join('\n'))
  assert.equal(plain(met({sees:'text',text:''},ar)),'كان فاضي')
})
