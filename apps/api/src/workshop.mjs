import {copyFileSync,existsSync,lstatSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {clean,clearFolder,directory,ensure,handoff,largestFile,projectId,safeName} from './artifacts.mjs'
import {isFont} from './fonts.mjs'
import {isPhone,isReady,phoneFiles,phoneNote,readReady,wantedReady} from './ready-files.mjs'
import {again} from './workshop-rules.mjs'

// A workshop is a folder where one employee writes real files, sees pictures of the result and improves it.
// The Office creates it, reads the result and removes it. Only checked files become a delivery.
export const makers=['frontend-developer','backend-developer','mobile-developer','ui-ux-designer']
export const rounds=3
const most={files:60,total:3000000}
const own=['pictures','reference']
const picture=/^\d-(desktop|phone)-\w{1,3}\.jpg$/
export const isPage=name=>/\.html?$/i.test(name)
export const pagesOf=files=>files.map(f=>f.path).filter(isPage).sort((a,b)=>Number(/^index\.html?$/i.test(b))-Number(/^index\.html?$/i.test(a))||a.split('/').length-b.split('/').length||a.localeCompare(b))

const gallery=(id,folder)=>['projects',id,'pictures',folder.slice(-36)]
function list(id,entry){
  return (entry.pictures??[]).filter(p=>picture.test(p.name)&&existsSync(join(directory(gallery(id,entry.folder)),p.name)))
}
export function savePictures(id,folder,bench,pictures){
  if(!pictures.length)return []
  const to=directory(gallery(id,folder),true)
  for(const {name} of pictures)copyFileSync(join(bench.folder,'pictures',name),join(to,name))
  return pictures
}
// Pictures of a delivery whose record was not kept. Their names still say which page and screen they show.
export function foundPictures(id,folder,files){
  const pages=pagesOf(files)
  if(!existsSync(join(directory(['projects',id]),'pictures',folder.slice(-36))))return []
  return readdirSync(directory(gallery(id,folder))).filter(name=>picture.test(name)&&pages[name[0]-1]).sort()
    .map(name=>({name,page:pages[name[0]-1],view:name.split('-')[1],about:'earlier picture'}))
}
export function readPictures(id,entry){
  if(!entry.pictures?.length)return []
  return list(id,entry).map(p=>({...p,data:'data:image/jpeg;base64,'+readFileSync(join(directory(gallery(id,entry.folder)),p.name)).toString('base64')}))
}

// Folders in use. Two tasks of one mandate may work at the same time.
const inUse=new Set()
// `others` gives the paths that independent tasks deliver, and it is asked again at every look, because they may finish meanwhile.
export function openBench(id,task,sensitive,material='',examples=[],others=()=>new Map()){
  ensure(projectId(id)&&/^T\d+$/.test(task),'path')
  const parent=directory(['projects',id,'workshop'],true)
  // Anything else here was left behind by an Office that stopped.
  for(const name of readdirSync(parent))if(!inUse.has(name))void clearFolder(join(parent,name))
  const base=['projects',id,'workshop',task+'-'+randomUUID()],folder=directory(base,true)
  const taken=new Map(),shared=[]
  let phone=false
  const put=(prefix,files)=>{
    for(const {path,content} of files){
      // Nobody edits these, so the Office adds them at the end.
      if(isReady(path))continue
      ensure(safeName(path),'path')
      const parts=[...prefix,...path.split('/')],name=parts.pop()
      writeFileSync(join(directory([...base,...parts],true),name),content,{flag:'wx',mode:0o600})
    }
  }
  const pictures=(prefix,entry)=>{
    const found=entry.pictures?.length?list(id,entry):[]
    if(found.length){
      const to=directory([...base,...prefix,'pictures'],true)
      for(const {name} of found)copyFileSync(join(directory(gallery(id,entry.folder)),name),join(to,name))
    }
    return found
  }
  // Read-only copies. Whoever makes, judges or tests a phone app has to know what it can use.
  const kit=()=>{
    if(phone)return
    phone=true
    for(const name of phoneFiles)writeFileSync(join(directory([...base,'reference','phone'],true),name.split('/').pop()),readReady(name),{flag:'wx',mode:0o600})
  }
  if(material)put(['reference'],[{path:'material.md',content:material}])
  // Only pictures, under neutral names. The owner's name for the work and their note go into the prompt as data.
  const shown=examples.filter(e=>e.pictures.length).map((e,i)=>{
    const place='example-'+(i+1),to=directory([...base,'reference',place],true)
    for(const {name,bytes} of e.pictures)writeFileSync(join(to,name),bytes,{flag:'wx',mode:0o600})
    return {place,name:e.name,note:e.note,pictures:e.pictures.map(p=>p.name)}
  })
  inUse.add(base.at(-1))
  return {folder,parts:base,material:!!material,examples:shown,
    start(files){put([],files);if(files.some(f=>isPhone(f.path)))kit()},
    kit,
    note:()=>phone?[phoneNote]:[],
    show:entry=>pictures([],entry),
    // Another employee's delivery. `code` files are published beside the new ones.
    refer(entry,files,code){
      put(['reference',entry.id],files)
      if(files.some(f=>isPhone(f.path)))kit()
      if(code)for(const file of files){taken.set(file.path.toLowerCase(),entry.id);shared.push(file)}
      return {files:files.map(f=>f.path).filter(name=>!isReady(name)),fonts:files.some(f=>isFont(f.path)),pictures:pictures(['reference',entry.id],entry).length}
    },
    shared:()=>shared,
    // An empty folder for the next pictures, so that none of the last round stays beside them.
    async album(){
      const place=join(folder,'pictures')
      await clearFolder(place)
      ensure(!existsSync(place),'pictures')
      return directory([...base,'pictures'],true)
    },
    collect(){
      const files=[],problems=[],clash=[],held=others()
      let total=0
      const walk=parts=>{
        for(const row of readdirSync(join(folder,...parts),{withFileTypes:true})){
          const path=[...parts,row.name].join('/')
          if(!parts.length&&own.includes(row.name)||isReady(path))continue
          if(row.isDirectory()){if(parts.length<6)walk([...parts,row.name]);else problems.push(path+': the folder is too deep.');continue}
          const file=join(folder,...parts,row.name),{size,nlink}=lstatSync(file)
          if(!row.isFile()||nlink!==1){problems.push(path+': only ordinary files are allowed.');continue}
          if(!safeName(path)||/^(ci|\.github|\.claude)\//i.test(path)||/(^|\/)claude(\.local)?\.md$/i.test(path)){problems.push(path+': this name, place or file type is not accepted. Use letters, digits, hyphens and underscores and an ordinary text source file, or remove it.');continue}
          if(taken.has(path.toLowerCase())){problems.push(path+': another task ('+taken.get(path.toLowerCase())+') already delivers this path. Use its file and remove this one.');continue}
          if(size>largestFile){problems.push(path+': larger than '+largestFile/1024+' KB. Split it.');continue}
          const content=readFileSync(file,'utf8').replace(/^\uFEFF/u,'')
          if(!content.trim()){problems.push(path+': the file is empty.');continue}
          if(content.includes('\uFFFD')){problems.push(path+': the file is not plain UTF-8 text.');continue}
          if(!clean(content,sensitive)){problems.push(path+': contains something that looks like a credential, a value assigned to a name such as password, secret or token, or a hidden control character. Remove it or rename the variable.');continue}
          total+=content.length
          files.push({path,content})
          // Finished work is never lost because of its name. What the maker leaves like this goes back when it is saved.
          const owner=held.get(path.toLowerCase())
          if(owner)clash.push(path+': another task ('+owner+') already delivers this path. Use its file, or move yours into a folder of its own, and remove this one.')
        }
      }
      walk([])
      if(files.length>most.files)problems.push('There are '+files.length+' files. Deliver at most '+most.files+'.')
      if(total>most.total)problems.push('The files are too large together. Stay under '+most.total/1000000+' MB.')
      if(!files.length&&!problems.length)problems.push('No file was written. Write the delivery into the working folder.')
      return {files:files.sort((a,b)=>a.path.localeCompare(b.path)),problems,clash}
    },
    close(){
      const free=()=>inUse.delete(base.at(-1))
      // A file that another program still holds is tried again beside the other work.
      try{rmSync(folder,{recursive:true,force:true});free()}catch{void clearFolder(folder).then(free)}
    }
  }
}

export const unfinished='The session that wrote these files ended before it was finished. Compare them with the task, complete what is missing or broken, then write the handoff.'
// Pages that belong to a program with its own server, or that load modules of another task, are not opened from disk.
const program=/(^|\/)package\.json$|\.(csproj|py|php|rb|go|java)$/i
export const standsAlone=(files,shared)=>!files.some(f=>program.test(f.path))&&!shared.some(f=>program.test(f.path)||/\.m?js$/i.test(f.path))
// Works in bounded rounds: build, look at the pictures, improve. `ask` spends one request. Its first text is for a new
// session and holds the whole task. Its second one is for the session that is still open and knows it.
// A correction is finished when its findings are solved, so it gets no extra round to improve the rest.
// `known` holds what was already found on the delivery that is being corrected.
// `read` looks for mistakes in the scripts without running them, and `left` holds what the earlier delivery kept of them.
export async function craft({bench,first,ask,shoot,read=async()=>[],more,fix=false,known,left,step=()=>{}}){
  // Files that were here before belong to an earlier delivery, so they never count as new work.
  const blank=!bench.collect().files.length,alike=text=>text.replace(/\d+/g,'0'),told=new Set([...(known??[]),...(left??[])].map(alike))
  let prompt=first,next,looked=false,best
  for(let round=1;;round++){
    step({round,act:'build'})
    let text,cut=false
    try{text=await ask(prompt,next)}
    catch(error){
      // A later round that fails never loses a version that was already complete.
      if(best&&['provider','program','cooldown'].includes(error.message))break
      // A first session can reach its time limit after most files are written. The next round finishes them.
      cut=round===1&&blank&&error.message==='provider'&&bench.collect().files.length>0
      if(!cut)throw error
      text='The session ended before its handoff. The files that it wrote were kept.'
    }
    const {files,problems,clash=[]}=bench.collect(),pages=pagesOf(files)
    const added=wantedReady(files).filter(name=>!bench.shared().some(f=>f.path===name)).map(path=>({path,content:readReady(path)}))
    let view={pictures:[],findings:[]}
    if(!problems.length&&pages.length){
      step({round,act:'look'})
      view=await shoot([...bench.shared(),...files,...added],pages)
    }
    const mistakes=problems.length?[]:await read(files)
    view={...view,findings:[...(cut?[unfinished]:[]),...clash,...view.findings]}
    // The maker hears about a fault of this kind once. It may have a reason, and a reviewer reads what is left.
    // A small correction of a page that nobody tried before is not the moment to repair the rest of it.
    // A check of the tester that fails is told again while its answer still changes.
    const {faults=[],failing=[]}=view,fresh=fix&&!known?[]:faults.filter(text=>!told.has(alike(text))),slips=fix&&!left?[]:mistakes.filter(text=>!told.has(alike(text))),news=[...fresh,...slips,...failing.filter(text=>!told.has(text))]
    if(!problems.length)best={...handoff(text,()=>false),files:[...files,...added],pictures:view.pictures,findings:[...view.findings,...faults],tried:view.tried,ran:view.ran,mistakes,rounds:round}
    const see=view.pictures.length>0&&!looked&&!fix
    if(round>=rounds||!more()||!problems.length&&!view.findings.length&&!news.length&&!see)break
    looked||=see
    for(const text of [...faults,...mistakes])told.add(alike(text))
    for(const text of failing)told.add(text)
    const seen={problems:[...problems,...view.findings],faults:fix?fresh:faults,mistakes:fix?slips:mistakes,failing,pictures:view.pictures,polish:view.polish,fix}
    prompt=first+'\n\n'+again(seen)
    next=again({...seen,open:true})
  }
  ensure(best,'files')
  return best
}
