import {existsSync,lstatSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {json,path} from '../../../scripts/common.mjs'
import {clean,directory,ensure,largestFile,projectId,safeName} from './artifacts.mjs'
import {readFont,wantedFonts} from './fonts.mjs'
import {pagesOf} from './workshop.mjs'
import {photograph} from './camera.mjs'

// Finished work that the owner likes. A new project gets its pictures as the level to reach.
// The code is not kept, because the next product should be as good and not the same.
export const limits={examples:12,pictures:12,picture:3145728,files:60,total:6291456,shelf:25165824,chosen:2,name:60,note:300}
const base=['office','memory','private','examples'],shelf=base.join('/')
const picture=/^[a-z0-9-]{1,40}\.(jpg|png|webp)$/
const known=id=>typeof id==='string'&&/^e-[a-f0-9]{12}$/.test(id)

const line=(value,limit)=>typeof value==='string'?value.replace(/\s+/gu,' ').trim().slice(0,limit+1):''
function kindOf(data){
  const head=data.subarray(0,12).toString('latin1')
  return head.startsWith('\xff\xd8\xff')?'jpg':head.startsWith('\x89PNG\r\n\x1a\n')?'png':head.startsWith('RIFF')&&head.endsWith('WEBP')?'webp':''
}

export function examples(){
  if(!existsSync(path(shelf)))return []
  // A folder without its record was never finished, so it is not offered.
  return readdirSync(directory(base)).filter(id=>known(id)&&existsSync(path(shelf+'/'+id+'/example.json')))
    .map(id=>({...json(shelf+'/'+id+'/example.json'),id})).sort((a,b)=>b.at-a.at)
}
export const exampleOf=id=>known(id)?examples().find(e=>e.id===id):undefined
export function examplePictures(id){
  const entry=exampleOf(id)
  return (entry?.pictures??[]).filter(p=>picture.test(p.name)&&existsSync(path(shelf+'/'+id+'/'+p.name))).map(p=>{
    const file=join(directory([...base,id]),p.name),{size,nlink}=lstatSync(file)
    ensure(lstatSync(file).isFile()&&nlink===1&&size<=limits.picture,'path')
    return {...p,bytes:readFileSync(file)}
  })
}

const stored=()=>examples().flatMap(e=>e.pictures.map(p=>lstatSync(path(shelf+'/'+e.id+'/'+p.name),{throwIfNoEntry:false})?.size??0)).reduce((sum,n)=>sum+n,0)

// The two early moments of an opening say nothing about the finished look.
export const settled=pictures=>pictures.filter(p=>!/-(0[ab]|u\d)\.jpg$/.test(p.name)).slice(0,limits.pictures)

// pictures: [{name,page,view,about,bytes}]
export function keepExample({name,note,pictures,sensitive}){
  name=line(name,limits.name);note=line(note,limits.note)
  ensure(name&&name.length<=limits.name&&note.length<=limits.note&&clean(name,sensitive)&&clean(note,sensitive),'text')
  ensure(examples().length<limits.examples,'full')
  // A backup made from the Office holds 64 MB with everything else in it.
  ensure(stored()+pictures.reduce((sum,p)=>sum+p.bytes.length,0)<=limits.shelf,'full')
  ensure(pictures.length&&pictures.length<=limits.pictures&&pictures.every(p=>picture.test(p.name)&&p.bytes.length<=limits.picture&&kindOf(p.bytes)),'pictures')
  const id='e-'+randomBytes(6).toString('hex'),to=directory([...base,id],true)
  try{
    for(const p of pictures)writeFileSync(join(to,p.name),p.bytes,{flag:'wx',mode:0o600})
    writeFileSync(join(to,'example.json'),JSON.stringify({name,note,at:Date.now(),pictures:pictures.map(({name,page,view,about})=>({name,page,view,about}))}),{flag:'wx',mode:0o600})
  }catch(error){rmSync(to,{recursive:true,force:true});throw error}
  return id
}
export function dropExample(id){
  ensure(exampleOf(id),'missing')
  rmSync(directory([...base,id]),{recursive:true,force:true,maxRetries:5,retryDelay:100})
}

// Files that the owner picked. A page is opened once to take its pictures, with its own images beside it. Pictures alone are kept as they are.
export async function readUpload(rows,shoot){
  ensure(Array.isArray(rows)&&rows.length&&rows.length<=limits.files,'files')
  const files=rows.map(({name,data})=>({name:String(name).replaceAll('\\','/'),bytes:Buffer.from(String(data),'base64')}))
  ensure(files.reduce((sum,f)=>sum+f.bytes.length,0)<=limits.total,'large')
  // A chosen folder brings its own name along. The page expects its files from the root.
  const top=files.every(f=>f.name.includes('/')&&f.name.split('/')[0]===files[0].name.split('/')[0])
  for(const f of files)f.path=top?f.name.split('/').slice(1).join('/'):f.name
  const images=files.filter(f=>kindOf(f.bytes))
  const pages=files.filter(f=>!images.includes(f)).map(f=>({path:f.path,content:f.bytes.toString('utf8')})).filter(f=>safeName(f.path)&&f.content.length<=largestFile)
  const open=pagesOf(pages)
  // A page that cannot be opened is an error. Its logo must not become the example.
  if(!files.some(f=>/\.html?$/i.test(f.path))&&images.length)return images.slice(0,limits.pictures).map(({bytes},i)=>({name:'own-'+(i+1)+'.'+kindOf(bytes),page:'',view:'own',about:'a picture from the owner',bytes}))
  ensure(open.length,'files')
  const fonts=wantedFonts(pages).filter(name=>!pages.some(f=>f.path===name)).map(name=>({path:name,content:readFont(name)}))
  // Served from memory to the closed browser and never written, so any relative name is fine here.
  return shoot([...pages,...fonts,...images.map(f=>({path:f.path,content:f.bytes}))],open.slice(0,1))
}

// The examples that a project follows. They are chosen with its plan.
const file=id=>'projects/'+id+'/material/examples.json'
export function chooseExamples(id,ids){
  ensure(projectId(id),'path')
  if(!ids.length&&!existsSync(path('projects/'+id+'/material')))return
  const to=join(directory(['projects',id,'material'],true),'examples.json')
  rmSync(to,{force:true})
  if(ids.length)writeFileSync(to,JSON.stringify({ids}),{flag:'wx',mode:0o600})
}
export function chosenExamples(id){
  ensure(projectId(id),'path')
  if(!existsSync(path(file(id))))return []
  const {ids}=json(file(id))
  // One that the owner removed later is simply no longer used.
  return Array.isArray(ids)?ids.slice(0,limits.chosen).filter(x=>exampleOf(x)):[]
}

export function registerExamples(app,{check,sensitive,camera=photograph}){
  const place='/v1/examples'
  let busy=false
  const list=()=>({limit:limits.examples,examples:examples().map(({id,name,note,at,pictures})=>({id,name,note,at,pictures}))})
  const refuse=error=>{
    check(error.message!=='large',413)
    check(error.message!=='full',409)
    check(error.message!=='browser-missing',502)
    check(!['text','pictures','files','camera'].includes(error.message))
    throw error
  }
  app.get(place,list)
  app.post(place+'/pictures',req=>{
    check(exampleOf(req.body?.id),404)
    return {pictures:examplePictures(req.body.id).map(({bytes,...p})=>({...p,data:'data:image/'+(p.name.endsWith('.jpg')?'jpeg':p.name.split('.').at(-1))+';base64,'+bytes.toString('base64')}))}
  })
  app.post(place+'/remove',req=>{
    check(exampleOf(req.body?.id),404)
    dropExample(req.body.id)
    return list()
  })
  // Pages open in the same closed browser that photographs deliveries. Nothing is sent to an AI here.
  app.post(place+'/add',{bodyLimit:Math.ceil(limits.total/3)*4+65536},async(req,reply)=>{
    check(!busy,409)
    busy=true
    const out=mkdtempSync(join(tmpdir(),'office-example-'))
    try{
      const {name,note,files}=req.body??{}
      const pictures=await readUpload(files,async(pages,open)=>settled((await camera({files:pages,pages:open,out})).pictures).map(p=>({...p,bytes:readFileSync(join(out,p.name))})))
      keepExample({name,note,pictures,sensitive})
      return reply.code(201).send(list())
    }catch(error){refuse(error)}
    finally{busy=false;rmSync(out,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
  })
}
