import {existsSync,lstatSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {path} from '../../../scripts/common.mjs'
import {directory,ensure,projectId} from './artifacts.mjs'

// The owner's own text for a project, such as a CV, a product sheet or old page copy.
// It stays in the project folder on this computer. The board, which can be published, never holds it.
export const materialLimit=20000
const place=id=>['projects',id,'material'],name='source.md'

export function saveMaterial(id,text){
  ensure(projectId(id),'path')
  // Also clears what an earlier unsaved plan with the same name left behind.
  if(!text&&!existsSync(path('projects/'+id+'/material')))return
  const file=join(directory(place(id),true),name)
  rmSync(file,{force:true})
  if(text)writeFileSync(file,text,{flag:'wx',mode:0o600})
}
export function readMaterial(id){
  ensure(projectId(id),'path')
  if(!existsSync(path('projects/'+id+'/material/'+name)))return ''
  const file=join(directory(place(id)),name),{size,nlink}=lstatSync(file)
  ensure(lstatSync(file).isFile()&&nlink===1&&size<=materialLimit*4,'path')
  return readFileSync(file,'utf8')
}
