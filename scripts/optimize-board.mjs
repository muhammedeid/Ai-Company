import {readFileSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const path='scripts/workflow.mjs'
const original=readFileSync(path,'utf8')
const newline=original.includes('\r\n')?'\r\n':'\n'
const changes=[
  ['  const seen = new Map()', '  let plannedRoutes'+newline+'  const seen = new Map()'],
  ["Object.hasOwn(json('office/routing.json'),t.route)", "Object.hasOwn(plannedRoutes ??= json('office/routing.json'),t.route)"],
  ["requireThat(!pending(data,t).length, 'Unfinished dependencies", "requireThat(t.after.every(id => seen.get(id).status === 'done'), 'Unfinished dependencies"]
]
if(changes.every(([,to])=>original.includes(to))){
  console.log('Board optimization already applied')
}else{
  let code=original
  for(const [from,to] of changes){
    if(code.split(from).length!==2 || code.includes(to))throw Error('Unexpected workflow version')
    code=code.replace(from,to)
  }
  const check=spawnSync(process.execPath,['--input-type=module','--check'],{input:code,encoding:'utf8'})
  if(check.status!==0)throw Error(check.stderr)
  if(process.argv[2]==='--apply'){
    const backup=path+'.pre-validation.bak'
    try{writeFileSync(backup,original,{flag:'wx'})}
    catch(error){if(error.code!=='EEXIST'||readFileSync(backup,'utf8')!==original)throw error}
    if(readFileSync(path,'utf8')!==original)throw Error('Workflow changed during verification')
    writeFileSync(path,code)
    console.log('Board optimization applied')
  }else console.log('Compatible. Pass --apply to install.')
}
