import {execFileSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {mkdirSync,writeFileSync,readFileSync,lstatSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {isolationArgs} from './check-isolation.mjs'

export const brief = [
  'Implement classify(input) in solution.cjs, exporting the function via module.exports.',
  'Input is a synthetic .NET log. Non-string input and logs with no recognized errors return [].',
  'Return an array of objects with exactly code and line fields, in first appearance order.',
  'Recognize whole ASCII word error followed by spaces or tabs then whole CS1002 or NETSDK1045, case-insensitive.',
  'ASCII word characters are letters, digits and underscore. Standalone warning codes do not count.',
  'Match all occurrences per line, left to right. Return each distinct code once, uppercase, with its first 1-based line.',
  'Treat CRLF, LF and bare CR as line breaks. Never join a prefix and code across lines.',
  'Example: error CS1002 returns [{"code":"CS1002","line":1}].',
  'Use Node.js 22 and pure JavaScript, no imports, console output, files, external calls or dependencies.'
].join('\n')

const codes=['CS1002','NETSDK1045']
const row=(code,line)=>({code,line})
export function fixtures(){
  const cases=[]
  const add=(group,input,...expected)=>cases.push({group,input,expected})
  for(const input of [null,false,19,{},[],['error CS1002'],'',' ','unknown','warning CS1002','error NETSDK9999'])add('invalid',input)
  for(const c of codes){
    const other=codes.find(v=>v!==c)
    for(const sep of ['\n','\r\n','\r']){
      add('lines',sep+'info'+sep+'ERROR\t'+c.toLowerCase(),row(c,3))
      add('lines','error'+sep+c)
      add('order','error '+c+sep+'error '+other+sep+'error '+c,row(c,1),row(other,2))
      add('order','warning '+other+sep+'error '+c+' error '+other,row(c,2),row(other,2))
    }
    for(const [prefix,suffix] of [['x',''],['_',''],['3',''],['','0'],['','_'],['','x']])add('tokens',prefix+'error '+c+suffix)
    for(const gap of [' ','\t','   ','\t \t'])add('tokens','(ErRoR'+gap+c+'): failed',row(c,1))
    add('privacy','C:\\synthetic\\private_fixture_812\\build.cs: error '+c+' : secret_fixture_317',row(c,1))
    add('privacy','user_fixture_917\nwarning '+other+'\nerror '+c+' error '+c,row(c,3))
    add('order','error '+c+' error '+c+' error '+other+' error '+c,row(c,1),row(other,1))
    add('lines','status\r\nfirst\nsecond\rerror '+c,row(c,4))
    add('tokens','error: '+c)
    add('tokens','error _'+c)
  }
  return cases
}
export function grade(results){
  const cases=fixtures()
  if(!Array.isArray(results)||results.length!==cases.length)throw Error('Invalid response count')
  let passed=0
  const groups={}
  for(const [i,{group,expected}] of cases.entries()){
    const got=results[i],bucket=groups[group]??={passed:0,total:0}
    bucket.total++
    if(Array.isArray(got)&&got.length===expected.length&&expected.every(({code,line},j)=>{
      const item=got[j]
      return item!==null&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===2&&item.code===code&&item.line===line
    })){passed++;bucket.passed++}
  }
  return {passed,total:cases.length,groups}
}

function referenceClassifier(input){
  const out=[]
  if(typeof input!=='string')return out
  input.split(/\r\n?|\n/).forEach((s,i)=>{
    for(const match of s.matchAll(/\berror[ \t]+(CS1002|NETSDK1045)\b/gi)){
      const code=match[1].toUpperCase()
      if(!out.some(item=>item.code===code))out.push({code,line:i+1})
    }
  })
  return out
}
const reference='module.exports = '+referenceClassifier.toString()

export function offlineControls(){
  const cases=fixtures()
  const correct=cases.map(({input})=>referenceClassifier(input))
  const checks={
    reference:grade(correct).passed,
    empty:grade(cases.map(()=>[])).passed,
    reversed:grade(correct.map(items=>items.slice().reverse())).groups.order.passed,
    extraFields:grade(correct.map(items=>items.map(item=>({...item,raw:'synthetic'})))).groups.privacy.passed
  }
  if(cases.length!==67||checks.reference!==67||checks.empty!==33||checks.reversed!==0||checks.extraFields!==0)
    throw Error('Offline controls changed. Do not compare submissions.')
  return checks
}

// The host never loads candidate JavaScript. Only the container receives candidate bytes and inputs.
const runner=`
const fs=require('node:fs')
const {source,inputs}=JSON.parse(fs.readFileSync(0,'utf8'))
if(fs.existsSync('/work/solution.cjs'))throw Error('Dirty workspace')
fs.writeFileSync('/work/solution.cjs',source,{flag:'wx'})
const classify=require('/work/solution.cjs')
process.stdout.write(JSON.stringify(inputs.map(input=>classify(input))))
`
export function containerArgs(image,name){
  const args=isolationArgs(image,name)
  if(args.at(-3)!==image||args.at(-2)!=='-e'||!args.includes('--network=none')||!args.includes('--read-only'))throw Error('Probe policy changed')
  args.splice(1,0,'--interactive')
  args[args.length-1]=runner
  return args
}
const root=fileURLToPath(new URL('../',import.meta.url))
const dir=join(root,'.local','harness-bench-v1')
const tracks=['claude-code','antigravity','freehand']
function prepare(){
  for(const id of tracks){
    const target=join(dir,id)
    mkdirSync(target,{recursive:true})
    const path=join(target,'TASK.md')
    if(!existsSync(path))writeFileSync(path,brief+'\n',{flag:'wx'})
    else if(readFileSync(path,'utf8')!==brief+'\n')throw Error('Existing task changed. Keep this run separate.')
  }
  console.log('P5 prepared',dir,'|',fixtures().length,'cases | No agent requests.')
}

function docker(args,input){
  const endpoint=process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock'
  const env={}
  for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[k])env[k]=process.env[k]
  return execFileSync('docker',['--host',endpoint,...args],{input,env,encoding:'utf8',timeout:25000,windowsHide:true,maxBuffer:65536,stdio:['pipe','pipe','pipe']}).trim()
}
function execute(image,source){
  const name='office-probe-'+randomUUID()
  const args=source===undefined?isolationArgs(image,name):containerArgs(image,name)
  try{
    const raw=docker(args,source===undefined?undefined:JSON.stringify({source,inputs:fixtures().map(x=>x.input)}))
    if(source===undefined){
      if(raw!=='OFFICE_PROBE_OK')throw Error()
      return
    }
    if(/private_fixture_812|secret_fixture_317|user_fixture_917/i.test(raw))throw Error()
    return grade(JSON.parse(raw))
  }catch{
    try{docker(['rm','-f',name])}catch{}
    throw Error('Container failed or returned invalid or unsafe output. Raw output withheld.')
  }
}
function inLab(score){
  try{if(docker(['info','--format','{{.OSType}}'])!=='linux')throw Error()}
  catch(e){throw Error(e.code==='ENOENT'?'Docker CLI missing':'Local Docker Linux engine unavailable')}
  let image
  try{image=docker(['image','inspect','--format','{{.Id}}','node:22-alpine'])}
  catch{throw Error('Trusted local node:22-alpine image required. No pull attempted.')}
  console.log('P4 image',image)
  execute(image)
  const control=execute(image,reference)
  const negative=execute(image,'module.exports = () => []')
  if(control.passed!==control.total||negative.passed>=control.total)throw Error('Control score mismatch')
  console.log('P4 base probe and fresh workspaces PASS. P5 reference',control.passed+'/'+control.total,'negative control',negative.passed+'/'+negative.total)
  if(!score)return
  const results=[]
  for(const id of tracks){
    const target=join(dir,id)
    const file=join(target,'solution.cjs')
    if(!existsSync(file)){console.log(id,'NO SUBMISSION');continue}
    if(!lstatSync(target).isDirectory()||!lstatSync(file).isFile()||lstatSync(file).size>16384)throw Error('Unexpected candidate file')
    const source=readFileSync(file,'utf8')
    const hash=createHash('sha256').update(source).digest('hex')
    try{
      const result=execute(image,source)
      results.push({id,hash,...result})
      console.log(id,JSON.stringify(result))
    }catch{
      results.push({id,hash,error:'invalid-output-or-runtime'})
      console.log(id,'FAILED | invalid output or runtime')
      process.exitCode=1
    }
  }
  if(!results.length)throw Error('No reviewed submissions available')
  const report=join(dir,'results-'+randomUUID()+'.json')
  writeFileSync(report,JSON.stringify({version:1,image,at:new Date().toISOString(),results},null,2),{flag:'wx'})
  console.log('Local scores',report)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const mode=process.argv[2]??'--prepare'
    if(process.argv.length>3||!['--prepare','--probe','--check','--score-reviewed'].includes(mode))throw Error('Expected --prepare, --check, --probe or --score-reviewed')
    if(mode==='--check'){
      const tests=['isolation','harness','harness-bench'].map(name=>join(root,'tests',name+'.test.mjs'))
      execFileSync(process.execPath,['--test',...tests],{cwd:root,stdio:'inherit'})
    }
    console.log('Offline controls PASS',offlineControls())
    prepare()
    if(mode!=='--prepare')inLab(mode==='--score-reviewed')
  }catch(error){console.error('HOLD |',error.message);process.exitCode=1}
}
