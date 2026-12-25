import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {directory,ensure,largestFile,safeName} from './artifacts.mjs'
import {foundPictures} from './workshop.mjs'

// Earlier deliveries stay on disk. The owner can go back to one without paying for the work again.
// Rejected versions stay on record too, so they are never offered as if nobody had read them.
const most=40
const fields=['folder','files','inputVersion','summary','summaryDetail','defects','checks','provider','at','votes','signature','workshop','pictures','notes','tried','ran','ranWith','rewritten','removed','effort','asked','clash','sole','settled']

// Call this before a new delivery replaces the entry. The owner's own objection is about what came next, so it is not kept.
export function keepVersion(entry,kept=entry.earlier??[]){
  const old=Object.fromEntries(fields.filter(k=>entry[k]!==undefined).map(k=>[k,entry[k]]))
  old.votes=(entry.votes??[]).filter(v=>v.role!=='owner')
  // What the owner asked for after this version belongs to the next one. Going back brings the right list back.
  if(entry.asked)old.asked=entry.asked.filter(x=>x.at<(entry.at??0))
  return [old,...kept.filter(v=>v.folder!==old.folder)].slice(0,most)
}

// Puts a version in place of the current one, which becomes an earlier version itself.
export function useVersion(entry,version){
  const earlier=keepVersion(entry).filter(v=>v.folder!==version.folder)
  for(const k of fields)if(version[k]===undefined)delete entry[k];else entry[k]=version[k]
  for(const k of ['tests','policy'])delete entry[k]
  entry.earlier=earlier
}

// Deliveries saved before versions were recorded are read from disk. Nothing is known about their reviews.
const scanned=new Map()
function scan(id,entry,name){
  const folder='projects/'+id+'/generated/'+name
  if(scanned.has(folder))return scanned.get(folder)
  const files=[],base=directory(folder.split('/'))
  const walk=parts=>{
    for(const row of readdirSync(join(base,...parts),{withFileTypes:true})){
      const path=[...parts,row.name].join('/'),file=join(base,...parts,row.name)
      if(row.isDirectory()){ensure(parts.length<8,'path');walk([...parts,row.name]);continue}
      const {size,nlink}=lstatSync(file)
      ensure(row.isFile()&&nlink===1&&size<=largestFile&&safeName(path)&&files.length<80,'path')
      files.push({path,hash:createHash('sha256').update(readFileSync(file,'utf8')).digest('hex')})
    }
  }
  walk([])
  ensure(files.length,'path')
  const version={folder,files:files.sort((a,b)=>a.path.localeCompare(b.path)),at:Math.round(lstatSync(base).mtimeMs),votes:[],signature:'',
    summary:'An earlier version that the owner chose.',provider:entry.provider,...(entry.workshop?{workshop:entry.workshop}:{}),pictures:foundPictures(id,folder,files)}
  scanned.set(folder,version)
  return version
}

export function versionsOf(id,entry){
  const known=entry.earlier??[],taken=new Set([entry.folder,...known.map(v=>v.folder)]),found=[]
  let names=[]
  try{names=readdirSync(directory(['projects',id,'generated']))}catch{/* Nothing is stored. */}
  for(const name of names){
    if(!name.startsWith(entry.id+'-')||!/^[a-f0-9-]{36}$/.test(name.slice(entry.id.length+1))||taken.has('projects/'+id+'/generated/'+name))continue
    // A folder that cannot be read safely is not offered.
    try{found.push(scan(id,entry,name))}catch{/* Not a complete delivery. */}
  }
  return [...known,...found].sort((a,b)=>b.at-a.at)
}
