import {existsSync,mkdirSync,lstatSync,writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {path} from './common.mjs'

const base='https://antigravity-cli-auto-updater-974169037036.us-central1.run.app'
const url='https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/windows-x64/cli_windows_x64.exe'
const sha='4a5492fed2cf8ee1b1fd3918c8ea321652847832eacbe7140ae5a66f168303e5b9ed3da0383789e705b58c0048dd1f164839e26219a08e61e0c6670d16e3a3e9'
const target=path('.local/agy/bin/agy.exe')
const valid=b=>createHash('sha512').update(b).digest('hex')===sha
async function main(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Requires Windows x64')
  for(const dir of ['.local','.local/agy','.local/agy/bin']){
    if(!existsSync(path(dir)))mkdirSync(path(dir))
    if(!lstatSync(path(dir)).isDirectory())throw Error('Unexpected directory')
  }
  if(existsSync(target)){
    if(!lstatSync(target).isFile()||!valid(readFileSync(target)))throw Error('Different executable present. No overwrite.')
    return
  }
  const m=await (await fetch(base+'/manifests/windows_amd64.json',{redirect:'error',signal:AbortSignal.timeout(15000)})).json()
  if(m.version!=='1.5.32'||m.url!==url||m.sha512.toLowerCase()!==sha)throw Error('Release changed. Use the vendor installer.')
  const length=310732544, size=8*1024*1024
  const bytes=Buffer.alloc(length)
  let next=0,done=0
  async function part(){
    while(next<length){
      const start=next,end=Math.min(length,start+size)-1
      next+=size
      const range=start+'-'+end
      const r=await fetch(url,{redirect:'error',headers:{Range:'bytes='+range},signal:AbortSignal.timeout(100000)})
      if(r.status!==206||r.headers.get('content-range')!=='bytes '+range+'/'+length)throw Error('Unexpected byte range')
      const b=Buffer.from(await r.arrayBuffer())
      if(b.length!==end-start+1)throw Error('Partial download')
      b.copy(bytes,start)
      done+=b.length
      if(done%(size*8)===0)console.log(Math.floor(done*100/length)+'%')
    }
  }
  await Promise.all([part(),part(),part(),part()])
  if(!valid(bytes))throw Error('Invalid checksum')
  try{writeFileSync(target,bytes,{flag:'wx'})}
  catch(e){if(e.code!=='EEXIST'||!valid(readFileSync(target)))throw e}
}
await main()
console.log('Verified Antigravity CLI 1.5.32 for Windows x64')
