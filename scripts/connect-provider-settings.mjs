import {readFileSync,writeFileSync,openSync,closeSync} from 'node:fs'
import {path} from './common.mjs'

const changes=[]
// Current checkouts ship with these connections. Later edits to a connected file
// must not stop the launcher, so look for the connection rather than exact text.
function update(name,connected,edits){
  const file=path('apps/web/src/'+name)
  const before=readFileSync(file,'utf8')
  let source=before.replaceAll('\r\n','\n')
  if(connected.every(text=>source.includes(text)))return
  for(const [anchor,replacement] of edits){
    if(source.includes(replacement)||source.split(anchor).length!==2)throw Error('Unexpected version of '+name+' near '+anchor)
    source=source.replace(anchor,()=>replacement)
  }
  changes.push({file,before,after:before.includes('\r\n')?source.replaceAll('\n','\r\n'):source})
}
update('App.tsx',["from './Providers'",'<RoomDefault.Provider','<Providers'],[
 ["import {Projects}", "import {Providers,RoomDefault} from './Providers'\nimport {Projects}"],
 [" const [page,go]", " const [roomDefault,setRoomDefault]=useState('')\n const [page,go]"],
 ["{page==='projects'&&<Projects", "{page==='projects'&&<RoomDefault.Provider value={roomDefault}><Projects"],
 ["select={select} refresh={refresh} open={open}/>}","select={select} refresh={refresh} open={open}/></RoomDefault.Provider>}"],
 ["{page==='settings'&&<article", "{page==='settings'&&client.providers&&<Providers service={client.providers} t={t} value={roomDefault} select={setRoomDefault}/>}\n {page==='settings'&&<article"]
])
update('dashboard/client.ts',['ProviderService',"'/v1/providers/check'"],[
 ["export interface Client {","import type {ProviderService} from '../Providers'\nexport interface Client {\n providers?:ProviderService"],
 ["path==='/v1/providers/claude/check'?45000","path.startsWith('/v1/providers/')?55000"],
 [" return {\n worker:{"," return {\n async providers(check){\n   const result=await request<Awaited<ReturnType<ProviderService>>>(check?'/v1/providers/check':'/v1/providers',token,check?'POST':'GET',check==='antigravity'?{reconnect:check}:check?{}:undefined)\n   return result.data\n },\n worker:{"]
])
update('rooms/Room.tsx',["from '../Providers'",'useContext(RoomDefault)'],[
 ["import {useEffect,useRef,useState}", "import {RoomDefault} from '../Providers'\nimport {useContext,useEffect,useRef,useState}"],
 ["  const selection=provider||(compatible?preferred:'')", "  const roomDefault=useContext(RoomDefault)\n  const selection=provider||(compatible?preferred:!task.route&&!task.modelId?roomDefault:'')"]
])
if(process.argv[2]==='--apply'){
 for(const {file} of changes)closeSync(openSync(file,'r+'))
 for(const {file,before} of changes){
  const backup=file+'.before-providers.bak'
  try{writeFileSync(backup,before,{flag:'wx'})}
  catch(error){if(error.code!=='EEXIST'||readFileSync(backup,'utf8')!==before)throw error}
 }
 for(const {file,before,after} of changes){
  if(readFileSync(file,'utf8')!==before)throw Error('Source changed during setup')
  writeFileSync(file,after)
 }
}
console.log('Provider settings files '+(process.argv[2]==='--apply'?'updated':'pending')+': '+changes.length)
