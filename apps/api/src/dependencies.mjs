import {createHash} from 'node:crypto'
import {acceptedAs} from '../../../scripts/common.mjs'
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
             parent.status==='done'&&acceptedAs(parent.result,receipt.folder)))throw Error('changed')
        return [id,receipt.folder,receipt.files]
      }
      if(parent.status!=='done'||acceptedAs(parent.result))throw Error('changed')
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
  function verify(t,checkParent=()=>{}){
    // Walk fresh on each check. A shared ancestor only needs one read per walk.
    const seen=new Set([t.id])
    const pending=[t]
    while(pending.length){
      const node=pending.pop()
      const current=version(node)
      const receipt=receipts.get(node.id)
      if(node!==t&&receipt?.inputVersion!==undefined&&receipt.inputVersion!==current)throw Error('changed')
      for(const id of node.after){
        if(seen.has(id))continue
        seen.add(id)
        const parent=byId.get(id)
        checkParent(parent)
        const entry=receipts.get(id)
        entry?.files.forEach((_,i)=>readOutput(t.project,entry,i))
        pending.push(parent)
      }
    }
  }
  return {version,stale,verify}
}
