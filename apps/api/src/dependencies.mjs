import {createHash} from 'node:crypto'
import {readOutput} from './artifacts.mjs'

// Approval of the same folder does not change its identity. Replacing it does.
export function dependencies(tasks,items){
  const byId=new Map(tasks.map(t=>[t.id,t]))
  const receipts=new Map(items.map(e=>[e.id,e]))
  const memo=new Map()
  function version(t){
    const inputs=t.after.map(id=>{
      const parent=byId.get(id)
      const receipt=receipts.get(id)
      if(parent?.project!==t.project)throw Error('changed')
      if(receipt){
        if(!(parent.status==='waiting'&&parent.reason==='Review '+receipt.folder ||
             parent.status==='done'&&parent.result?.startsWith('Owner accepted '+receipt.folder+' ')))throw Error('changed')
        return [id,receipt.folder,receipt.files]
      }
      if(parent.status!=='done'||parent.result?.startsWith('Owner accepted projects/'))throw Error('changed')
      return [id,parent.result]
    })
    return createHash('sha256').update(JSON.stringify(inputs)).digest('hex')
  }
  function stale(t){
    if(!t||t.status==='done')return false
    if(memo.has(t.id))return memo.get(t.id)
    memo.set(t.id,true)
    const item=receipts.get(t.id)
    if(!item)return true
    try{
      const outdated=(item.inputVersion===undefined?t.after.length>0:item.inputVersion!==version(t)) ||
        t.after.some(id=>stale(byId.get(id)))
      memo.set(t.id,outdated)
      return outdated
    }catch{return true}
  }
  function verify(t){
    version(t)
    for(const id of t.after){
      const parent=receipts.get(id)
      parent?.files.forEach((_,i)=>readOutput(t.project,parent,i))
    }
  }
  return {version,stale,verify}
}
