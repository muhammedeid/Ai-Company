// Lint, types and known holes in packages, for each kind of project that a delivery can hold.
// Every fault is one line: its kind, the place and a short code. The Office reads nothing else from the log of the build.
// Written by the AI Office. The Office replaces this file when it uploads a delivery.
import {spawnSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join,relative,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readSource,readable} from './source.mjs'

const windows=process.platform==='win32',most=25
const call=(cwd,command,...args)=>{
  const r=spawnSync(command,args,{cwd,encoding:'utf8',maxBuffer:67108864,shell:windows&&['npm','npx'].includes(command)})
  return {ok:r.status===0,out:r.stdout??'',all:(r.stdout??'')+(r.stderr??'')}
}
const data=text=>{try{return JSON.parse(text)}catch{return null}}
const place=(root,cwd,file)=>relative(root,resolve(cwd,file)).split(sep).join('/')
// The places come before the words of the tool, so the reader of the log meets the fault under its own name.
function report({fail},rows,words=''){
  const seen=[...new Set(rows.map(([kind,...rest])=>[kind,rest.filter(Boolean).join(' ')].join(' ')))]
  for(const line of seen.slice(0,most))fail(...line.split(' '))
  if(words)console.log(words.trimEnd())
  return seen.length
}
// A tool that did not run says nothing about the delivery, and a pass must never mean that nobody looked.
const missing=({fail},tool,words)=>{fail('tool-missing',tool);console.log(words.slice(-2000))}

// The highest of the versions that close each hole.
const newest=list=>list.sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1)
const severe=/^(high|critical)$/i

// A package or version that does not exist is for the maker. A server that does not answer is not.
const absent=/npm (?:err!|error) code (?:ETARGET|E404|ERESOLVE|EINVALIDPACKAGENAME)|No matching distribution found|ResolutionImpossible|conflicting dependencies|Invalid requirement|error NU(?:1101|1102|1103|1107|1605)\b/i
export function installPackages(step,dir){
  let mode=existsSync(join(dir,'package-lock.json'))?'ci':'install'
  const install=()=>{step.start(dir,'npm '+mode);return call(dir,'npm',mode,'--ignore-scripts','--no-audit','--no-fund')}
  let r=install()
  // A maker without a command line cannot renew the lock file after changing a version, so package.json decides then.
  if(!r.ok&&mode==='ci'&&/npm (?:err!|error) code EUSAGE/i.test(r.all)){console.log('package-lock.json does not fit package.json any more.');mode='install';r=install()}
  if(r.ok)console.log(r.all.trimEnd())
  else if(absent.test(r.all))report(step,[['package-missing',place(step.root,dir,'package.json')]],r.all)
  else missing(step,'npm-'+mode,r.all)
  return r.ok
}
export function audit(step,dir){
  const manifest=join(dir,'package.json'),{dependencies={},optionalDependencies={}}=data(readFileSync(manifest,'utf8'))??{}
  if(!Object.keys({...dependencies,...optionalDependencies}).length)return
  step.start(dir,'npm audit, for what is delivered')
  // Tools that only build the project are not delivered, so their holes do not count.
  let found
  for(let i=0;!found?.vulnerabilities&&i<2;i++)found=data(call(dir,'npm','audit','--omit=dev','--json').out)
  if(!found?.vulnerabilities)return missing(step,'npm-audit','The list of known holes did not answer.')
  const rows=Object.values(found.vulnerabilities).filter(v=>severe.test(v.severity)),path=place(step.root,dir,'package.json')
  // A hole deep inside is closed through the package that the delivery itself asks for.
  const direct=rows.filter(v=>v.isDirect)
  report(step,(direct.length?direct:rows).map(v=>['package-risk',path,v.name,v.fixAvailable?.name===v.name?v.fixAvailable.version:'']))
}

const program=(dir,root,name)=>{
  for(let at=dir;;at=dirname(at)){
    const file=join(at,'node_modules','.bin',name+(windows?'.cmd':''))
    if(existsSync(file))return file
    if(at===root||at===dirname(at))return ''
  }
}
const typeFaults=(root,dir,words)=>[...words.matchAll(/^(?:(\S[^\r\n(]*)\((\d+),\d+\): )?error (TS\d+):/gm)].map(m=>['code-types',place(root,dir,m[1]??'tsconfig.json')+(m[2]?':'+m[2]:''),m[3]])
// The project's own build. Some faults of the compiler only show when it writes its files.
export function buildPackage(step,dir){
  step.start(dir,'npm run build')
  const r=call(dir,'npm','run','build')
  if(r.ok)console.log(r.all.trimEnd())
  else if(!report(step,typeFaults(step.root,dir,r.all),r.all))step.fail('npm-build')
  return r.ok
}
export function inspectPackage(step,dir,scripts,framework){
  const {root}=step
  if(existsSync(join(dir,'tsconfig.json'))){
    const parts=/"references"\s*:/.test(readFileSync(join(dir,'tsconfig.json'),'utf8'))
    // Files of Vue or Svelte need the checker of their own framework.
    const tool=framework?'vue-tsc':'tsc',local=program(dir,root,tool),args=[...(parts?['-b']:['--noEmit','-p','.']),'--pretty','false']
    if(local||!framework){
      step.start(dir,'type check')
      const r=local?spawnSync(local,args,{cwd:dir,encoding:'utf8',maxBuffer:67108864,shell:windows}):spawnSync(process.execPath,[join(compiler(),'bin','tsc'),...args],{cwd:dir,encoding:'utf8',maxBuffer:67108864})
      const words=(r.stdout??'')+(r.stderr??''),rows=typeFaults(root,dir,words)
      if(r.status!==0)rows.length?report(step,rows,words):missing(step,tool,words)
    }
  }
  // The project's own ESLint adds to the reader of the Office. Its rules about style never stop a build, and a script of
  // another kind is left alone, because it cannot say which of its complaints is a mistake.
  if(!/^\s*eslint\b[^&|;]*$/.test(scripts.lint??'')||/(^|\s)(-f|--format)\b/.test(scripts.lint))return
  step.start(dir,'npm run lint, for real mistakes only')
  const files=data(call(dir,'npm','run','--silent','lint','--','--format','json').out)
  if(!Array.isArray(files))return console.log('ESLint gave no list, so only the reader of the Office judged this code.')
  const rows=files.flatMap(f=>f.messages.filter(m=>m.severity===2&&mistakes.includes(m.ruleId)).map(m=>['code-lint',place(root,dir,f.filePath)+':'+(m.line??1),m.ruleId]))
  report(step,rows,files.flatMap(f=>f.messages.map(m=>place(root,dir,f.filePath)+':'+m.line+' '+m.message)).join('\n'))
}
const mistakes=('no-undef no-const-assign no-dupe-keys no-dupe-args no-dupe-class-members no-dupe-else-if no-self-assign no-import-assign no-obj-calls no-this-before-super '+
  'constructor-super getter-return no-unsafe-finally no-unreachable for-direction valid-typeof use-isnan react-hooks/rules-of-hooks @typescript-eslint/no-floating-promises').split(' ')

let own
const temporary=()=>own??=mkdtempSync(join(tmpdir(),'office-tools-'))
process.on('exit',()=>{if(own)try{rmSync(own,{recursive:true,force:true})}catch{/* The runner is discarded. */}})
// One fixed version for projects that bring none.
function compiler(){
  const home=join(temporary(),'node_modules','typescript')
  if(!existsSync(home))call(temporary(),'npm','install','--prefix',temporary(),'--ignore-scripts','--no-audit','--no-fund','typescript@6.0.3')
  return home
}
export async function inspectSource(step,files){
  const read=files.map(file=>({path:place(step.root,step.root,file),file})).filter(f=>/\.(html?|[cm]?js|jsx|tsx?)$/i.test(f.path)).map(f=>({path:f.path,content:readFileSync(f.file,'utf8')}))
  if(!read.some(readable))return
  step.start(step.root,'reading the scripts for mistakes')
  let ts
  try{ts=(await import('typescript')).default}catch{/* Only the Office itself has one here. */}
  if(!ts?.createProgram)try{ts=(await import(pathToFileURL(join(compiler(),'lib','typescript.js')))).default}catch(error){return missing(step,'typescript',String(error.message))}
  const found=readSource(ts,read)
  report(step,found.map(f=>[f.broken?'page-syntax':'code-lint',f.path+':'+f.line,f.code]),found.map(f=>f.path+':'+f.line+' '+f.text).join('\n'))
}

// Mistakes that .NET only warns about: a call that nobody waits for, a value given to itself, a comparison that is always the same.
const slips=['CS4014','CS1717','CS0472','CS0665','CS0252','CS0253']
export function buildDotnet(step,file){
  const cwd=dirname(file),{root}=step
  step.start(cwd,'dotnet build '+basename(file))
  const r=call(cwd,'dotnet','build',basename(file),'-warnaserror:'+slips.join(','))
  const rows=[...r.all.matchAll(/^\s*(\S[^\r\n(]*)\((\d+),\d+\): error ([A-Z]{2,4}\d+):/gm)].map(m=>[slips.includes(m[3])?'code-lint':'code-types',place(root,cwd,m[1])+':'+m[2],m[3]])
  if(r.ok)console.log(r.all.trimEnd())
  else if(!report(step,[...rows,...(absent.test(r.all)?[['package-missing',place(root,cwd,basename(file))]]:[])],r.all))step.fail('dotnet-build')
  step.start(cwd,'packages of '+basename(file)+' with known holes')
  const listed=call(cwd,'dotnet','list',basename(file),'package','--vulnerable','--include-transitive','--format','json'),found=data(listed.out.slice(Math.max(0,listed.out.indexOf('{'))))
  // Without a finished restore there is no list, and the build has already said why.
  if(!found?.projects||found.problems?.length)return r.ok?missing(step,'dotnet-list',listed.all):undefined
  report(step,found.projects.flatMap(p=>(p.frameworks??[]).flatMap(f=>[...(f.topLevelPackages??[]),...(f.transitivePackages??[])])
    .filter(x=>x.vulnerabilities?.some(v=>severe.test(v.severity))).map(x=>['package-risk',place(root,cwd,p.path),x.id])))
}

const tools=['ruff==0.17.8','mypy==2.5.0','pip-audit==2.10.1']
export function inspectPython(step,files,requirements){
  const {root}=step,home=join(temporary(),'python'),bin=name=>join(home,windows?'Scripts':'bin',name+(windows?'.exe':''))
  const made=call(root,'python3','-m','venv',home),ready=made.ok?call(root,bin('python'),'-m','pip','install','-q','--disable-pip-version-check',...tools):made
  if(!ready.ok)return missing(step,'python-tools',ready.all)
  const names=files.map(f=>place(root,root,f))
  step.start(root,'ruff, for real mistakes only')
  const lint=call(root,bin('ruff'),'check','--isolated','--no-cache','--select','E9,F50,F52,F6,F7,F811,F82','--output-format','json',...names),rows=data(lint.out)
  if(!Array.isArray(rows))missing(step,'ruff',lint.all)
  else report(step,rows.map(r=>['code-lint',place(root,root,r.filename)+':'+r.location.row,r.code]),rows.map(r=>place(root,root,r.filename)+':'+r.location.row+' '+r.message).join('\n'))
  step.start(root,'mypy')
  const types=call(root,bin('mypy'),'--config-file=','--cache-dir='+join(temporary(),'mypy'),'--ignore-missing-imports','--namespace-packages','--explicit-package-bases','--disable-error-code','var-annotated','--no-error-summary','--no-color-output',...names)
  const wrong=[...types.all.matchAll(/^([^\r\n:]+\.py)(?::(\d+))?: error: .*?(?:\[([\w-]+)\])?\r?$/gm)].map(m=>['code-types',place(root,root,m[1])+(m[2]?':'+m[2]:''),m[3]])
  if(!types.ok)wrong.length?report(step,wrong,types.all):missing(step,'mypy',types.all)
  for(const file of requirements){
    if(!/^\s*[A-Za-z]/m.test(readFileSync(file,'utf8')))continue
    step.start(dirname(file),'pip-audit '+basename(file))
    const r=call(dirname(file),bin('pip-audit'),'-r',basename(file),'--format','json','--progress-spinner','off'),found=data(r.out)
    // This list gives no weight to a hole, so each one counts that a newer version closes.
    if(!found?.dependencies&&absent.test(r.all))report(step,[['package-missing',place(root,dirname(file),basename(file))]],r.all)
    else if(!found?.dependencies||found.dependencies.some(d=>d.skip_reason))missing(step,'pip-audit',r.all)
    else report(step,found.dependencies.map(d=>[d.name,d.vulns?.map(v=>newest([...v.fix_versions??[]].slice(0,1))).filter(Boolean)??[]]).filter(([,fixes])=>fixes.length)
      .map(([name,fixes])=>['package-risk',place(root,dirname(file),basename(file)),name,newest(fixes)]))
  }
}
