import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'

// A fixed synthetic probe only. No host path, caller command or provider credential is accepted.
const fixture=`
const fs=require('node:fs'),assert=require('node:assert/strict')
assert.equal(process.getuid(),65534)
assert.equal(process.getgid(),65534)
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()).filter(x=>x!=='lo'),[])
assert.match(fs.readFileSync('/proc/self/status','utf8'),/^CapEff:\\s+0+$/m)
assert.match(fs.readFileSync('/proc/self/status','utf8'),/^NoNewPrivs:\\s+1$/m)
assert.ok(fs.readFileSync('/proc/self/mountinfo','utf8').split('\\n').some(line=>line.split(' ')[4]==='/'&&line.split(' ')[5].split(',').includes('ro')))
assert.equal(fs.existsSync('/var/run/docker.sock'),false)
fs.writeFileSync('/work/sample','synthetic',{flag:'wx'})
assert.equal(fs.readFileSync('/work/sample','utf8'),'synthetic')
console.log('OFFICE_PROBE_OK')
`
export function isolationArgs(image,name){
  if(!/^sha256:[a-f0-9]{64}$/.test(image)||!/^office-probe-[a-f0-9-]{36}$/.test(name))throw Error('Unexpected image or probe ID')
  return ['run','--rm','--name',name,'--pull=never','--network=none','--read-only','--cap-drop=ALL',
    '--security-opt=no-new-privileges','--user=65534:65534','--memory=192m','--cpus=1','--pids-limit=48',
    '--tmpfs=/work:rw,noexec,nosuid,nodev,size=8m,uid=65534,gid=65534,mode=0700','--workdir=/work',
    '--entrypoint=node',image,'-e',fixture]
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3||process.argv[2]!=='--probe')throw Error('Use --probe with a trusted local node:22-alpine image')
  const endpoint=process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock'
  const env={...process.env}
  for(const key of Object.keys(env))if(/^DOCKER_/i.test(key))delete env[key]
  const docker=(args,timeout=10000)=>execFileSync('docker',['--host',endpoint,...args],
    {env,encoding:'utf8',timeout,windowsHide:true,maxBuffer:65536,stdio:['ignore','pipe','pipe']}).trim()
  let image
  try{image=docker(['image','inspect','--format','{{.Id}}','node:22-alpine'])}
  catch{throw Error('Local Docker or node:22-alpine unavailable. No pull attempted.')}
  const name='office-probe-'+randomUUID()
  try{
    if(docker(isolationArgs(image,name),20000)!=='OFFICE_PROBE_OK')throw Error('Unexpected result')
    console.log('Synthetic isolation probe passed. Agent execution remains disabled.')
  }catch{
    try{docker(['rm','-f',name])}catch{}
    throw Error('Isolation probe failed. Check local Linux container support and container '+name)
  }
}
