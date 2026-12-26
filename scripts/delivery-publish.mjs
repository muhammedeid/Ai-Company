import {spawnSync} from 'node:child_process'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {read,requireThat as check} from './common.mjs'
import {board,reviseTasks} from './workflow.mjs'
import {gh,github} from './project-ci.mjs'
import {baseline,blob,snapshot} from './delivery-ci.mjs'
import {heldBack,loose} from '../apps/api/src/build-trust.mjs'
import {checksFile,checksKey} from '../apps/api/src/acceptance.mjs'
import {readOutput} from '../apps/api/src/artifacts.mjs'
import {guide,guides,pointers,written} from './project-guide.mjs'

// Uploads one reviewed delivery to the project's own private repository, on its default branch.
// It never merges, deploys, deletes, changes access or touches a repository with other content.
const marker='ci/delivery.json'
const starter=['README.md','.gitignore','LICENSE']
const mark='office-delivery'
export const refusals=['account','repo-name','repo-missing','repo-public','repo-closed','repo-used','remote-changed','unsafe','reserved-path','stopped','sent','github']
export class Refusal extends Error{}
const refuse=(ok,code)=>{if(!ok)throw new Refusal(code)}
export const repoName=name=>typeof name==='string'&&/^[a-zA-Z0-9][\w.-]{0,99}$/.test(name)&&!/\.(git|wiki)$/i.test(name)
const gate=phone=>Object.fromEntries([['.github/workflows/delivery-check.yml','delivery-check.yml'],['ci/verify.mjs','verify.mjs'],['ci/steps.mjs','steps.mjs'],['ci/quality.mjs','quality.mjs'],['ci/source.mjs','source.mjs'],['ci/phone.mjs','phone.mjs'],...(phone?[['.github/workflows/phone-ios.yml','phone-ios.yml']]:[])]
  .map(([name,source])=>[name,read('scripts/delivery-gate/'+source)]))

// A plain site can be put online from the repository by the owner. The Office only adds the settings and never deploys.
// The list names every file that visitors may load, so notes, tests and anything added later stay out of the site.
const site=/\.(html?|css|m?js|json|svg|txt|xml|webmanifest)$/i
const inner=/\.md$|(^|\/)(docs?|notes?|tests?|specs?)\/|\.(test|spec)\.m?js$|(?<!^robots)\.txt$/i
const hosted=['wrangler.jsonc','.assetsignore'],owned=/^wrangler\.(json|toml)$/i
export function hosting(paths,name){
  const shown=paths.filter(p=>!inner.test(p)).sort()
  // The pages of a phone app are no site.
  if(paths.includes('phone-app.json')||!shown.includes('index.html')||!shown.every(p=>site.test(p))||shown.some(p=>/(^|\/)package\.json$/i.test(p)||owned.test(p)))return {}
  const worker=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-+|-+$/g,'')||'site'
  const folders=[...new Set(shown.flatMap(p=>p.split('/').slice(0,-1).map((_,i,parts)=>parts.slice(0,i+1).join('/'))))].sort()
  // Cloudflare builds a preview of every other branch only when this block is present. It may stay empty.
  return {'wrangler.jsonc':JSON.stringify({$schema:'https://unpkg.com/wrangler/config-schema.json',name:worker,compatibility_date:'2026-12-01',assets:{directory:'./'},previews:{}},null,2)+'\n',
    '.assetsignore':'# Visitors can load only the files named here.\n/*\n'+folders.map(p=>'!/'+p+'/\n/'+p+'/*\n').join('')+shown.map(p=>'!/'+p+'\n').join('')}
}

export function prepare(id,task,folder,name,account,safe){
  const data=board()
  const linked=data.projects.find(p=>p.id===id)?.repo??''
  refuse(linked||repoName(name),'repo-name')
  const repo=linked||'https://github.com/'+account+'/'+name
  refuse(repo.toLowerCase().startsWith('https://github.com/'+account.toLowerCase()+'/'),'account')
  const {t,entry,manifest,slug,sent}=snapshot(data,id,task,repo)
  check(entry.folder===folder,'Delivery changed')
  const files=gate(entry.files.some(f=>f.path==='phone-app.json'))
  entry.files.forEach((file,i)=>{
    refuse(!/^(ci|\.github)\//i.test(file.path),'reserved-path')
    const content=readOutput(id,entry,i)
    refuse(safe(content),'unsafe')
    files[file.path]=content
  })
  // Written every time, so an earlier task's checks never run against this delivery.
  files['ci/acceptance.json']=checksFile(entry.tests)
  refuse(safe(files['ci/acceptance.json']),'unsafe')
  delete manifest.checks
  if(entry.tests?.length)manifest.checks=checksKey(entry.tests)
  // The commits whose whole content the Office sent, or the owner accepted.
  const trusted=data.tasks.filter(x=>x.project===id&&x.ci?.repo?.toLowerCase()===slug.toLowerCase()).flatMap(x=>[!x.ci.mixed&&x.ci.commit,x.status==='done'&&x.ci.sha]).concat(sent).filter(Boolean)
  return {task:t.id,repo,slug,account,linked:!!linked,manifest,files,trusted}
}

// `confirm` asks the Office whether the approval still holds, right before each change on GitHub.
// A stop after the first file was sent is not the same as a stop before it, so it has its own answer.
export function upload({slug,account,linked,manifest,files,trusted=[]},api=github,confirm=()=>true,pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)){
  const base='repos/'+slug
  refuse(api('GET','user').login?.toLowerCase()===account.toLowerCase(),'account')
  let repo=api('GET',base),fresh=false
  if(!repo){
    refuse(!linked,'repo-missing')
    refuse(confirm(),'stopped')
    fresh=true
    repo=api('POST','user/repos',{name:slug.split('/')[1],private:true,auto_init:true})
  }
  refuse(repo.private===true,'repo-public')
  refuse(repo.full_name?.toLowerCase()===slug.toLowerCase()&&!repo.archived&&/^[\w.-]+$/.test(repo.default_branch),'repo-closed')
  const ref=base+'/git/ref/heads/'+repo.default_branch
  let head
  // A new repository can need a moment before its first commit is visible.
  for(let i=0;!head;i++)try{head=api('GET',ref).object.sha}catch(error){if(i>=3)throw error;pause(1500)}
  const parent=api('GET',base+'/git/commits/'+head)
  const previous=api('GET',base+'/git/trees/'+parent.tree.sha+'?recursive=1')
  refuse(!previous.truncated,'repo-used')
  const at=new Map(previous.tree.filter(e=>e.type==='blob').map(e=>[e.path,e.sha]))
  let old={blobs:{}}
  if(at.has(marker)){
    try{old=JSON.parse(Buffer.from(api('GET',base+'/git/blobs/'+at.get(marker)).content,'base64').toString('utf8'))}catch(error){if(!(error instanceof SyntaxError))throw error;refuse(false,'repo-used')}
    // Another gate, such as the SQL one, keeps its own evidence in this file.
    refuse(old?.project===manifest.project&&old.gate===mark,'repo-used')
  }else refuse([...at.keys()].every(name=>starter.includes(name)),'repo-used')
  // GitHub writes a one-line README when the Office creates the repository. Anything else is someone's work.
  const untouched=sha=>Buffer.from(api('GET',base+'/git/blobs/'+sha).content,'base64').toString('utf8').trim()==='# '+repo.name
  // Several deliveries can make one site, so the list covers all of them. Settings that the owner changed on GitHub stay.
  const parts=[...new Set([...Object.keys(old.blobs??{}),...Object.keys(files)])].filter(p=>!/^(ci|\.github)\//.test(p)&&!hosted.includes(p)&&!guides.includes(p))
  const seen=name=>files[name]??Buffer.from(api('GET',base+'/git/blobs/'+at.get(name)).content,'base64').toString('utf8')
  const notes=pointers(guide(slug.split('/')[1],parts.filter(p=>p in files||at.has(p)),seen,(files['ci/acceptance.json']??'[]').trim()!=='[]'))
  // A guide that somebody else wrote stays, also when it came with an earlier delivery.
  for(const name of guides)if(name in files||at.has(name)&&(old.blobs?.[name]!==at.get(name)||!written(name,seen(name))))delete notes[name]
  files={...notes,...([...at.keys()].some(name=>owned.test(name))?{}:hosting(parts,slug.split('/')[1])),...files}
  for(const name of hosted)if(at.has(name)&&name in files&&![blob(files[name]),old.blobs?.[name]].includes(at.get(name)))delete files[name]
  const blobs=Object.fromEntries(Object.entries(files).map(([name,text])=>[name,blob(text)]))
  // Someone may have edited these files on GitHub. Never overwrite that work.
  for(const [name,sha] of Object.entries(blobs))
    refuse(!at.has(name)||[sha,old.blobs?.[name]].includes(at.get(name))||name==='README.md'&&(fresh||untouched(at.get(name))),'remote-changed')
  const content={...files,[marker]:JSON.stringify({...manifest,gate:mark,files:Object.keys(files).filter(name=>!/^(ci|\.github)\//.test(name)&&!hosted.includes(name)&&!(name in notes)),blobs:{...old.blobs,...blobs}},null,2)+'\n'}
  // This call already sends the files, although no branch shows them yet.
  refuse(confirm(),'stopped')
  const tree=api('POST',base+'/git/trees',{base_tree:parent.tree.sha,tree:Object.entries(content).map(([path,text])=>({path,mode:'100644',type:'blob',content:text}))})
  // Somebody else committed here since then. This upload keeps their work, so its build is about more than the delivery.
  const mixed=at.has(marker)&&!trusted.includes(head)
  const place={slug:repo.full_name,repo:'https://github.com/'+repo.full_name,...(mixed?{mixed}:{})}
  if(tree.sha===parent.tree.sha)return {sha:head,...place}
  refuse(confirm(),'sent')
  const {sha}=api('POST',base+'/git/commits',{tree:tree.sha,parents:[head],message:'Add reviewed delivery '+manifest.task})
  refuse(confirm(),'sent')
  try{api('PATCH',base+'/git/refs/heads/'+repo.default_branch,{sha,force:false})}
  catch(error){
    // Only the answer may be lost. The branch itself tells.
    let now
    try{now=api('GET',ref).object.sha}catch{/* Still unknown. */}
    // The caller keeps the name of this commit, so it is recognised when it did arrive.
    if(now!==sha)throw mixed?error:Object.assign(error,{made:sha})
  }
  return {sha,...place}
}

// Connects the uploaded delivery to its build. The board must still hold the same revision.
export function link(id,task,input,verify=()=>{}){
  reviseTasks(data=>{
    verify()
    const {t,manifest}=snapshot(data,id,task,input.repo)
    check(manifest.digest===input.manifest.digest,'Delivery changed during upload')
    data.projects.find(p=>p.id===id).repo=input.repo
    // An investigation that waits for the owner keeps waiting, whatever is uploaded next.
    const held=heldBack(t.ci),hold=held.length?{hold:held}:{}
    if(t.ci?.repo!==input.slug)t.ci={repo:input.slug,status:'pending',...hold}
    // The exact check that was sent with this upload. A run with any other one proves nothing.
    const gate=baseline(input.files)
    const {upload='',repo,run,attempt,followup,allowed,failure,resolvedCode}=t.ci,checks=input.manifest.checks??''
    // Another commit, gate or list of checks: the earlier result no longer describes this upload.
    // A result for this very commit is read again, because it was judged under other rules.
    // So is a failure that proved nothing: the owner asked for another look, and the run may have been repeated since.
    if(t.ci.status==='failed'&&loose(t.ci)||upload!==checks||t.ci.commit!==input.sha||!!t.ci.mixed!==!!input.mixed||JSON.stringify(t.ci.gate)!==JSON.stringify(gate))
      t.ci={repo,...(t.ci.gate&&t.ci.sha!==input.sha?{run,attempt}:{}),followup,...(allowed?{allowed}:{}),...hold,resolvedCode:failure?.code??resolvedCode,status:'pending',gate,commit:input.sha,...(input.mixed?{mixed:true}:{}),...(checks?{upload:checks}:{})}
  },{before(){},after(){}})
}

// The sign-in belongs to the GitHub CLI on this computer. The Office never reads the token.
export function account(execute=spawnSync){
  const result=execute(gh,['api','--hostname','github.com','-i','user'],{encoding:'utf8',timeout:20000,windowsHide:true,maxBuffer:1048576})
  if(result.error)return {status:'missing'}
  if(result.status!==0)return {status:'signed-out'}
  const [head,...body]=result.stdout.split(/\r?\n\r?\n/)
  let login
  try{login=JSON.parse(body.join('\n\n')).login}catch{return {status:'signed-out'}}
  if(!/^[a-z\d-]+$/i.test(login??''))return {status:'signed-out'}
  const scopes=/^x-oauth-scopes:(.*)$/im.exec(head)?.[1].split(',').map(s=>s.trim()).filter(Boolean)
  return {status:scopes?.length&&!['repo','workflow'].every(s=>scopes.includes(s))?'scope':'ready',account:login}
}

if(!isMainThread&&workerData?.kind==='office-github'){
  const {input,answer}=workerData
  const confirm=()=>{
    Atomics.store(answer,0,0)
    parentPort.postMessage({confirm:true})
    Atomics.wait(answer,0,0,10000)
    return Atomics.load(answer,0)===1
  }
  let result
  try{result=input?upload(input,github,confirm):account()}
  catch(error){result={refused:error instanceof Refusal?error.message:'github',...(error.made?{made:error.made}:{})}}
  parentPort.postMessage(result)
}
// GitHub CLI calls block, so they run outside the Office's own thread.
function apart(input,confirm=()=>false){
  return new Promise((resolve,reject)=>{
    const answer=new Int32Array(new SharedArrayBuffer(4))
    const worker=new Worker(new URL(import.meta.url),{workerData:{kind:'office-github',input,answer},execArgv:[]})
    const timeout=setTimeout(()=>{reject(Error('GitHub timeout'));void worker.terminate()},180000)
    worker.on('message',value=>{
      if(!value.confirm)return resolve(value)
      Atomics.store(answer,0,confirm()?1:2)
      Atomics.notify(answer,0)
    })
    worker.once('error',reject)
    worker.once('exit',()=>{clearTimeout(timeout);reject(Error('GitHub worker closed'))})
  })
}
export const uploadApart=(input,confirm)=>apart(input,confirm)
export const accountApart=()=>apart()
