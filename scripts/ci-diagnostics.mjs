// Only these fixed diagnostics can leave the classifier. The log is untrusted
// and never becomes a prompt, board title, file path or executable instruction.
const rules = [
  // Printed by scripts/delivery-gate/verify.mjs after it opens the page in a browser.
  [/OFFICE_CHECK acceptance \d/,'acceptance','frontend-developer','The page does not do what an acceptance check expects. Compare it with the acceptance criteria.'],
  [/OFFICE_CHECK code-types\b/,'code-types','backend-developer','The code does not compile, or a value does not have the type that is expected. Correct the cause at each place.'],
  [/OFFICE_CHECK code-lint\b/,'code-lint','frontend-developer','The code has a mistake that breaks it when it runs, such as a name that does not exist. Correct the cause at each place.'],
  [/OFFICE_CHECK package-risk\b/,'package-risk','backend-developer','A package has a known serious security hole. Ask for a version that closes it, or do without the package.'],
  [/OFFICE_CHECK package-missing\b/,'package-missing','backend-developer','A package cannot be installed as the delivery asks for it. Use names and versions that exist and fit together.'],
  [/OFFICE_CHECK phone-app\b/,'phone-app','mobile-developer','phone-app.json is wrong. It needs a name of up to 30 plain characters, an id such as com.example.tickets, and a page, an svg icon and a colour such as #0a7f5a that really exist. A server program belongs into the folder api, because everything beside the pages goes into the app. Pages must not load files from the top folders api, server, backend, functions, migrations, test, tests, docs or ci, which stay out of the app.'],
  // The Office itself makes the native project, so its maker cannot correct this.
  [/OFFICE_CHECK phone-build\b/,'phone-build','devops-engineer','The pages are fine, but the native app around them was not built. Check the runner, the Android tools and the versions in ci/phone.mjs.'],
  [/OFFICE_CHECK page-syntax\b/,'page-syntax','frontend-developer','A script file does not parse. Complete the file and check its brackets and quotes.'],
  [/OFFICE_CHECK page-missing\b/,'page-missing','frontend-developer','The page asks for a style, script, image or font file that is not in the delivery. Correct the path or add the file.'],
  [/OFFICE_CHECK page-error\b/,'page-error','frontend-developer','The page throws a JavaScript error while it loads or is used. Handle missing data and failed requests.'],
  [/OFFICE_CHECK page-empty\b/,'page-empty','frontend-developer','The page opens without visible content. Render a first state before any data arrives.'],
  [/OFFICE_CHECK not-covered\b/,'not-covered','backend-developer','No build or check reaches one of the code files. Add a package.json with a build script, or a project file, that compiles it, and keep source outside build output folders.'],
  [/OFFICE_CHECK page-overflow\b/,'page-overflow','frontend-developer','The page scrolls sideways at 390px or 1280px. Keep every element inside the page width, and hide text with clip instead of a large left offset.'],
  [/column name [^\r\n]{0,512}does not exist|invalid (?:column|object) name|constraint [^\r\n]{0,512}conflict|SQL gate failed during (?:002_|test_002)|\b(?:ORA-00904|ORA-00942|SQLSTATE[ :\[]+(?:42703|42P01))\b/i,
    'sql-schema','database-engineer','Compare the migration and tests with the accepted schema. Verify forward migration and rollback.'],
  [/\berror CS\d{4}\b|\.cs\(\d+,\d+\):\s*error\b|\berror (?:FS|BC)\d{4,5}\b/i,
    'backend-compile','backend-developer','Check backend compiler errors against accepted contracts and rebuild the affected project.'],
  [/\berror TS\d{4,5}\b|\bTS\d{4,5}:|(?:\.tsx?|\.jsx?)\b[^\r\n]{0,100}\b(?:type error|syntaxerror|error:)|module not found: (?:error: )?can.t resolve|failed to resolve import|React (?:build failed|error:)|\[vite\]: Rollup failed to resolve/i,
    'frontend-compile','frontend-developer','Check UI imports and types against accepted contracts. Repeat type checking and the frontend build.'],
  [/execution failed for task ['"]?:app:|:app:\S+ FAILED\b|android resource linking failed|manifest merger failed|dexarchive(?:merger|builder)exception|duplicate class [^\r\n]{0,200}found in modules|xcodebuild[^\r\n]{0,120}(?:failed|code 65)|(?:gradle|react native|android|iOS) build failed/i,
    'mobile-build','mobile-developer','Review mobile build dependencies and platform settings. Repeat the failing mobile build.'],
  [/\b(?:fail(?:ed)?[ \t]+\S{0,256}(?:integration|\.test\.|\.spec\.|e2e)|(?:integration|e2e) tests?\b[^\r\n]{0,100}\bfail(?:ed|ure)|assertionerror\b|assert\.\w+\(\) failure|failed!\s+-\s+failed:\s*[1-9]|[1-9]\d* tests? failed\b)|^not ok \d+/im,
    'integration-test','qa-engineer','Reproduce the failing test in isolation and compare expected behavior with the accepted contract.'],
  [/OFFICE_CHECK tool-missing\b|no space left on device|disk full|not enough space on the disk|unable to connect to the docker daemon|cannot connect to the docker daemon|runner (?:is )?(?:offline|unavailable)|lost communication with (?:the )?(?:agent|runner)|\berror (?:NU\d{4}|NETSDK\d{4}|MSB\d{4})\b|\b(?:EAI_AGAIN|ENOSPC|ETIMEDOUT|ECONNRESET)\b|npm (?:err!|error) code (?:ERESOLVE|E401|E404)|unable to load the service index/i,
    'build-infrastructure','devops-engineer','Check runner capacity, toolchain and package source availability before retrying.']
]

// These faults may need a file that the delivery does not have yet.
export const needsFile=code=>['not-covered','page-missing','code-types'].includes(code)
// Rule names of the checkers that say more than their place. Any other word in the log is dropped.
const known=new Set(('return-value arg-type assignment attr-defined name-defined union-attr call-arg index operator override syntax misc func-returns-value '+
  'no-undef no-const-assign no-dupe-keys no-dupe-args no-dupe-class-members no-dupe-else-if no-self-assign no-import-assign no-obj-calls no-this-before-super '+
  'constructor-super getter-return no-unsafe-finally no-unreachable for-direction valid-typeof use-isnan react-hooks/rules-of-hooks @typescript-eslint/no-floating-promises').split(' '))
const place=({path,line,word})=>path+(line?' line '+line:'')+(/^[A-Z]{1,6}\d{2,5}$/.test(word)||known.has(word)?' ('+word+')':'')
// Only what a manifest really asks for counts, not a word in its description.
function asks(path,text,name){
  const same=new RegExp('^'+name.split(/[-_.]+/).join('[-_.]+')+'$','i')
  let names=[]
  if(/\.json$/i.test(path))try{const m=JSON.parse(text);names=['dependencies','optionalDependencies','devDependencies','peerDependencies'].flatMap(k=>Object.keys(m[k]??{}))}catch{/* A broken file asks for nothing. */}
  else names=[...text.matchAll(/\.txt$/i.test(path)?/^\s*([A-Za-z\d][\w.-]*)/gm:/<PackageReference\b[^>]*\bInclude\s*=\s*"([^"]+)"/gi)].map(m=>m[1])
  return names.some(n=>same.test(n))
}
// Turns the places that a build named into words. The log is untrusted, so a path counts only when the delivery has that
// file, and the name of a package only when the delivery asks for it. `open` reads one delivered file.
export function explainPlaces(places,has,open){
  const own=places.filter(p=>has(p.path)&&(p.line||!places.some(q=>q.line&&q.path===p.path&&q.code===p.code))),lines=own.map(p=>{
    if(p.code!=='package-risk')return [p.code,place(p)]
    let text=''
    try{text=open(p.path)}catch{/* The place is enough. */}
    const asked=!!p.word&&asks(p.path,text,p.word)
    return [p.code,p.path+': '+(asked?p.word+(/^\d+(\.\d+){1,3}$/.test(p.version)?', closed in '+p.version:''):'one that another package brings in, so raise the versions of the packages in this file')]
  })
  return {own:own.length>0,text:code=>{
    const list=[...new Set(lines.filter(l=>l[0]===code).map(l=>l[1]))]
    return list.length?'Places: '+list.slice(0,12).join('; ')+'.'+(list.length>12?' There are more like these.':''):''
  }}
}
export function diagnosticLesson(code){
  const rule=rules.find(r=>r[1]===code)
  if(rule)return {owner:rule[2],finding:rule[3]}
}
export function diagnose(log) {
  if (typeof log === 'string') {
    // Bound work and ignore ANSI formatting. A LocalDB startup line alone is
    // weaker evidence than a later compiler, schema or assertion failure.
    const text = log.slice(-2 * 1024 * 1024).replace(/\x1b\[[0-9;]*m/g,'')
    let first = Infinity
    let result
    for (const [pattern,code,owner,finding] of rules) {
      const hit = pattern.exec(text)
      if (hit && hit.index < first) {
        first = hit.index
        result = {code,owner,finding}
      }
    }
    // Numbers only. The Office looks up the matching checks in its own record. An error during a check counts for that check.
    const failed=[...new Set([...text.matchAll(/OFFICE_CHECK (?:acceptance|page-\w+ check) (\d{1,2})\b/g)].map(m=>Number(m[1])))].slice(0,12)
    if (failed.length&&/^(acceptance|page-\w+)$/.test(result?.code)) result.checks=failed
    // Raw words from the log. Only explainPlaces may turn them into text.
    const places=[...text.matchAll(/OFFICE_CHECK (code-types|code-lint|page-syntax|package-risk|package-missing) ([\w./-]{1,120})(?::(\d{1,6}))?(?: (@?[\w./-]{1,100}))?(?: (\d[\w.-]{0,30}))?[ \t\r]*$/gm)].slice(0,60)
      .map(([,code,path,line,word='',version=''])=>({code,path,line,word,version}))
    if (places.length&&result) result.places=places
    if (result) return result
    if (/SqlLocalDB|LocalDB instance/i.test(text))
      return {code:'localdb-runner',owner:'devops-engineer',finding:'Verify LocalDB installation and instance startup on the isolated runner.'}
  }
  return {code:'ci-unknown',owner:'devops-engineer',finding:'Inspect the first failing CI step and reproduce it before assigning a fix.'}
}

async function preview(){
  if(process.argv.length!==2||process.stdin.isTTY)throw Error('Pipe a build log on standard input.')
  const chunks=[]
  let size=0
  for await(const chunk of process.stdin){
    size+=chunk.length
    if(size>2*1024*1024)throw Error('Use a failed step log of at most 2 MiB.')
    chunks.push(chunk)
  }
  if(!size)throw Error('Empty log.')
  console.log(JSON.stringify(diagnose(Buffer.concat(chunks).toString('utf8')),null,2))
}
import {pathToFileURL} from 'node:url'
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  preview().catch(error=>{console.error(error.message);process.exitCode=1})
}
