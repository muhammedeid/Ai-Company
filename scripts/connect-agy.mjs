import {readFileSync,writeFileSync,openSync,closeSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {path} from './common.mjs'

const updates=[]
function patch(file,edits){
  const target=path(file)
  const old=readFileSync(target,'utf8')
  let code=old.replaceAll('\r\n','\n')
  const marker='// Office Antigravity integration v1'
  if(code.startsWith(marker+'\n'))return
  for(const [from,to] of edits){
    if(code.split(from).length!==2)throw Error('Unexpected source in '+file+' near '+from)
    code=code.replace(from,()=>to)
  }
  code=marker+'\n'+code
  if(file.endsWith('.mjs')){
    const check=spawnSync(process.execPath,['--check','--input-type=module'],{input:code,encoding:'utf8'})
    if(check.status!==0)throw Error(check.stderr)
  }
  updates.push({target,old,code:old.includes('\r\n')?code.replaceAll('\n','\r\n'):code})
}
const agy="import {agyProvider,completeAgy} from './antigravity.mjs'\n"
patch('apps/api/src/rooms.mjs',[
  ["import { registerWorker }",agy+"import { registerWorker }"],
  ["\n    const file = filename(task)","\n    const google=agyProvider()\n    if(google)providers.push(google)\n    const file = filename(task)"],
  ["answer = provider === 'instinct'","answer = provider.startsWith('agy:') ? await completeAgy({provider,prompt:full,consent,recheck:current}) : provider === 'instinct'"]
])
patch('apps/api/src/worker.mjs',[
  ["import {readRecords",agy+"import {readRecords"],
  ["'claudeLimit,drafts,limit,model,opus,reuse,shared':", "(Object.hasOwn(options,'antigravity')?'antigravity,claudeLimit,drafts,limit,model,opus,reuse,shared':'claudeLimit,drafts,limit,model,opus,reuse,shared'):"],
  ["check(typeof options.shared", "check((!Object.hasOwn(options,'antigravity')||typeof options.antigravity==='boolean')&&typeof options.shared"],
  ["function route(t){","function route(t){\n  if(['google-fast','google-plan'].includes(t.route))return 'agy:'+t.modelId"],
  ["'opus','instinct'].includes(model)","'opus','instinct','antigravity'].includes(model)"],
  ["(model==='planned'?route(t):model)","(model==='planned'?route(t):model==='antigravity'?(agyProvider()||'antigravity'):model)"],
  ["if(!['saved','instinct'].includes(provider))used++","if(['haiku','sonnet','opus'].includes(provider))used++"],
  ["raw=item.provider==='instinct'?","raw=item.provider.startsWith('agy:')?await completeAgy({provider:item.provider,prompt:header+prompt,artifactContext:true,consent:true,recheck:current}):\n              item.provider==='instinct'?"]
])
patch('apps/api/src/routing.mjs',[
  ["  let provider\n","  const google=options.antigravity===true&&providers.find(p=>p.startsWith('agy:'))\n  let provider\n"],
  ["  else if(shared", "  else if(options.antigravity===true&&['planning','routine'].includes(tier))provider=google||'antigravity'\n  else if(shared"],
  ["provider!=='instinct'&&used", "provider!=='instinct'&&provider!==google&&used"]
])
patch('apps/api/src/chat.mjs',[
  ["import { claudeModel",agy+"import { claudeModel"],
  ["return { messages, instinct, claude }","return { messages, instinct, claude, ...(agyProvider()?{antigravity:agyProvider()}:{}) }"],
  ["body.mode === 'claude' ? 5","['claude','antigravity'].includes(body.mode) ? 5"],
  ["['local','instinct','claude']","['local','instinct','claude','antigravity']"],
  ["check(mode === 'claude' ?","const google=mode==='antigravity'\n      check(google ? !!body.modelId && body.modelId===agyProvider() : mode === 'claude' ?"],
  ["(mode === 'claude' ? current.claude","(google ? body.modelId===agyProvider() : mode === 'claude' ? current.claude"],
  ["answer = mode === 'claude'", "answer = google ? await completeAgy({provider:body.modelId,prompt:'Role: '+id+'\\n'+prompt,consent,recheck}) : mode === 'claude'"]
])
patch('apps/web/src/employees/profiles.ts',[
  ["'local'|'instinct'|'claude'","'local'|'instinct'|'claude'|'antigravity'"],
  ["messages:Chat[]; instinct:boolean;","messages:Chat[]; instinct:boolean; antigravity?:string;"],
  ["modelId?:NonNullable<History['claude']>","modelId?:string"]
])
patch('apps/web/src/employees/ChatPanel.tsx',[
  ["const remote=source==='instinct'||source==='claude'","const google=source==='antigravity'\n  const remote=google||source==='instinct'||source==='claude'"],
  ["const modelId=history?.claude","const modelId=google?history?.antigravity:history?.claude"],
  ["...(source==='claude'&&modelId","...((google||source==='claude')&&modelId"],
  ["const guidance=source", "const guidance=google?t('راجع الحصة واقفل الاستخدام المدفوع قبل الإرسال.','Check quota and disable extra usage before sending.'):source"],
  ["m.mode==='claude'?'Claude'","m.mode==='antigravity'?'Antigravity':m.mode==='claude'?'Claude'"],
  ['<option value="claude" disabled={!modelId}>Claude CLI {modelId}</option>','<option value="claude" disabled={!history?.claude}>Claude CLI {history?.claude}</option>\n              <option value="antigravity" disabled={!history?.antigravity}>Antigravity {history?.antigravity}</option>'],
  ["{source==='claude'?t(", "{google?t('إرسال الرسالة والدور إلى ','Send text and role to ')+modelId:source==='claude'?t("],
  ["              source==='claude'?t(", "              google?t('إرسال إلى Antigravity','Send to Antigravity'):source==='claude'?t("]
])
patch('apps/web/src/rooms/Room.tsx',[
  ["external&&source!=='instinct'&&<LoginCheck","external&&['sonnet','opus','haiku'].includes(source)&&<LoginCheck"],
  ["{external&&source==='instinct'&&", "{external&&source.startsWith('agy:')&&<p>{t('راجع حصة Antigravity واقفل الاستخدام المدفوع.','Check Antigravity quota and disable extra usage.')}</p>}\n        {external&&source==='instinct'&&"]
])
patch('apps/web/src/rooms/Worker.tsx',[
  ['type Config={focus?', 'type Config={antigravity?:boolean;focus?'],
  ['<label className="worker-choice"><input type="checkbox" data-testid="worker-shared"', '<label className="worker-choice"><input type="checkbox" checked={!!config.antigravity} onChange={e=>edit({antigravity:e.target.checked})}/>{t("استخدم Antigravity للتخطيط والمهام الروتينية قبل Instinct","Use Antigravity first for planning and routine work")}</label>\n            <label className="worker-choice"><input type="checkbox" data-testid="worker-shared"'],
  ["{plan.queue.some(r=>r.provider==='instinct')", "{plan.queue.some(r=>r.provider.startsWith('agy:'))&&<p role='alert'>{t('راجع حصة Antigravity. حد Claude لا ينطبق عليه.','Check Antigravity quota. The Claude limit only counts Claude calls.')}</p>}\n          {plan.queue.some(r=>r.provider==='instinct')"],
  ["['saved','instinct','haiku','sonnet','opus'].map","Array.from(new Set(plan?.queue.map(row=>row.provider)??[])).map"],
  ["['sonnet','haiku','opus','instinct'].map","['sonnet','haiku','opus','instinct','antigravity'].map"]
])
for(const file of ['apps/web/src/dashboard/client.ts','apps/web/src/mobile/connection.ts']){
  patch(file,[["credentials:'omit'","credentials:location.protocol==='https:'?'same-origin':'omit'"]])
}
if(process.argv[2]==='--apply'){
  for(const {target} of updates)closeSync(openSync(target,'r+'))
  for(const {target,old} of updates){
    if(readFileSync(target,'utf8')!==old)throw Error('Source changed')
    const backup=target+'.before-agy.bak'
    try{writeFileSync(backup,old,{flag:'wx'})}
    catch(error){if(error.code!=='EEXIST'||readFileSync(backup,'utf8')!==old)throw error}
  }
  for(const {target,code} of updates)writeFileSync(target,code)
  console.log('Connected files:',updates.length)
}else console.log('Compatible files pending:',updates.length)
