// Only these fixed diagnostics can leave the classifier. The log is untrusted
// and never becomes a prompt, board title, file path or executable instruction.
const rules = [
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
  [/no space left on device|disk full|not enough space on the disk|unable to connect to the docker daemon|cannot connect to the docker daemon|runner (?:is )?(?:offline|unavailable)|lost communication with (?:the )?(?:agent|runner)|\berror (?:NU\d{4}|NETSDK\d{4}|MSB\d{4})\b|\b(?:EAI_AGAIN|ENOSPC|ETIMEDOUT|ECONNRESET)\b|npm (?:err!|error) code (?:ERESOLVE|E401|E404)|unable to load the service index/i,
    'build-infrastructure','devops-engineer','Check runner capacity, toolchain and package source availability before retrying.']
]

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
