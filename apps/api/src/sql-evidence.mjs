import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {json,path} from '../../../scripts/common.mjs'

export const migrationPaths=['db/002_notify_rbac_up.sql','db/002_notify_rbac_down.sql','db/test_002.sql','docs/db-migration-notes.md']
export const digest=text=>createHash('sha256').update(text).digest('hex')
export const fingerprint=entry=>digest(JSON.stringify([entry.id,entry.folder,entry.files]))
export const journal=(id,entry)=>'office/memory/private/sql-'+id+'-'+entry.id+'.json'
export function migration(entry){
  return entry.owner==='database-engineer'&&migrationPaths.every(name=>entry.files.some(f=>f.path===name))
}
export function gate(id,entry,repo){
  if(!migration(entry))return entry.owner==='database-engineer'&&entry.files.some(f=>migrationPaths.includes(f.path))?{status:'missing'}:undefined
  const file=journal(id,entry)
  const pending={status:'missing'}
  if(!existsSync(path(file)))return pending
  const state=json(file)
  if(state.digest!==fingerprint(entry)||!/^https:\/\/github\.com\/[\w-]+\/[\w-]+$/.test(repo??'')||
    state.repo!==repo||!(/^[a-f0-9]{40}$/.test(state.sha)))return pending
  const link=Number.isSafeInteger(state.run)?repo+'/actions/runs/'+state.run:repo+'/commit/'+state.sha
  const status=state.result==='success'&&Number.isSafeInteger(state.run)&&state.run>0?(state.baseline==='verified'?'passed':'smoke'):
    state.result==='pending'?'running':'failed'
  return {status,link,sha:state.sha}
}
