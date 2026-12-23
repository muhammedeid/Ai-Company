// Builds and tests whatever this repository contains, then opens its pages in a real browser.
// Written by the AI Office. The Office replaces this file when it uploads a delivery.
import {spawn,spawnSync} from 'node:child_process'
import {createServer} from 'node:http'
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,extname,join,relative,resolve,sep} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

const root=resolve(process.argv[2]??'.')
const skip=new Set(['node_modules','bin','obj','dist','build','ci','.git','.github'])
const walk=(dir,out=[])=>{
  for(const e of readdirSync(dir,{withFileTypes:true})){
    if(e.isDirectory()){if(!skip.has(e.name))walk(join(dir,e.name),out)}
    else if(e.isFile())out.push(join(dir,e.name))
  }
  return out
}
const files=walk(root),of=pattern=>files.filter(f=>pattern.test(f))
const inside=(file,dirs)=>dirs.some(d=>file.startsWith(d+sep))
let checked=0,failed=0
function fail(code,...detail){failed++;console.error('OFFICE_CHECK '+code,...detail)}
function run(cwd,command,...args){
  checked++
  console.log('> '+[command,...args].join(' ')+' ('+(relative(root,cwd)||'.')+')')
  const ok=spawnSync(command,args,{cwd,stdio:'inherit',shell:process.platform==='win32'}).status===0
  if(!ok)failed++
  return ok
}

// Every delivered code file must be reached by a check. A pass must never mean "nobody looked".
const covered=new Set()
const cover=list=>{for(const f of list)covered.add(f)}
const under=(dir,pattern)=>of(pattern).filter(f=>f.startsWith(dir+sep))
const compiled=new Set(),packages=of(/[\\/]package\.json$/).map(dirname),built=[]
for(const dir of packages){
  const {scripts={}}=JSON.parse(readFileSync(join(dir,'package.json'),'utf8'))
  if(!run(dir,'npm',existsSync(join(dir,'package-lock.json'))?'ci':'install','--ignore-scripts','--no-audit','--no-fund'))continue
  if(scripts.build&&run(dir,'npm','run','build')){
    compiled.add(dir)
    cover(under(dir,/\.([cm]?[jt]sx?|vue|svelte|s[ac]ss|less)$/i))
    const out=['dist','build'].map(n=>join(dir,n)).find(d=>existsSync(join(d,'index.html')))
    if(out){built.push(out);cover(under(dir,/\.html?$/i))}
  }
  if(scripts.test&&!/no test specified/.test(scripts.test))run(dir,'npm','test')
}

const solutions=of(/\.slnx?$/i),projects=of(/\.csproj$/i)
const listed=solutions.map(f=>readFileSync(f,'utf8')).join('\n')
for(const file of [...solutions,...projects.filter(f=>!listed.split(/["\\/]/).includes(basename(f)))])run(dirname(file),'dotnet','build',basename(file))
for(const file of projects)cover(under(dirname(file),/\.(cs|cshtml|razor)$/i))
for(const file of projects)if(/Microsoft\.NET\.Test\.Sdk/i.test(readFileSync(file,'utf8')))run(dirname(file),'dotnet','test',basename(file))
for(const file of of(/\.py$/))covered.add(file)&&run(dirname(file),'python3','-m','py_compile',basename(file))

const pages=of(/\.html?$/i).filter(f=>!covered.has(f)).map(f=>[root,f]).concat(built.map(d=>[d,join(d,'index.html')]))
cover(pages.map(p=>p[1]))
for(const file of of(/\.[cm]?js$/)){
  checked++
  covered.add(file)
  const source=readFileSync(file)
  const tries=[['--check','-'],['--input-type=module','--check','-']].map(args=>spawnSync(process.execPath,args,{input:source,encoding:'utf8'}))
  // A build may compile JSX in a .js file. Only Node stopping at a tag counts as that.
  const jsx=inside(file,[...compiled])&&tries.some(r=>/SyntaxError: Unexpected token '<'/.test(r.stderr))
  if(!jsx&&!tries.some(r=>r.status===0))fail('page-syntax',relative(root,file))
}

const types={'.html':'text/html','.htm':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'}
async function openPages(){
  const browser=[process.env.CHROME_PATH,'google-chrome','google-chrome-stable','chromium'].find(c=>c&&spawnSync(c,['--version']).status===0)
  if(!browser)return fail('browser-missing')
  let base=root,folder=root
  const server=createServer((req,res)=>{
    let name
    try{name=decodeURIComponent(req.url.split('?')[0]).replace(/\/$/,'/index.html')}catch{name='/'}
    const file=[base,folder].map(d=>resolve(d,'.'+name)).find((f,i)=>f.startsWith([base,folder][i]+sep)&&existsSync(f)&&statSync(f).isFile())
    if(!file){res.statusCode=404;return res.end()}
    res.setHeader('Content-Type',(types[extname(file).toLowerCase()]??'application/octet-stream')+'; charset=utf-8')
    res.end(readFileSync(file))
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+server.address().port
  const profile=mkdtempSync(join(tmpdir(),'page-check-'))
  const child=spawn(browser,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
  try{
    const portFile=join(profile,'DevToolsActivePort')
    for(let i=0;i<150&&!(existsSync(portFile)&&readFileSync(portFile,'utf8').includes('\n'));i++)await delay(100)
    const debug='http://127.0.0.1:'+readFileSync(portFile,'utf8').split('\n')[0]
    for(const [dir,file] of pages)for(const [width,height] of [[390,700],[1280,760]]){
      checked++
      base=dir;folder=dirname(file)
      const label=relative(root,file)+' at '+width+'px'
      const target=await (await fetch(debug+'/json/new?about:blank',{method:'PUT'})).json()
      const socket=new WebSocket(target.webSocketDebuggerUrl)
      await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=()=>no(Error('Browser connection failed'))})
      let id=0,loaded
      const waiting=new Map(),load=new Promise(done=>{loaded=done})
      socket.onmessage=({data})=>{
        const m=JSON.parse(data)
        if(m.id)waiting.get(m.id)?.(m.result??{})
        else if(m.method==='Page.loadEventFired')loaded()
        else if(m.method==='Runtime.exceptionThrown')fail('page-error',label,m.params.exceptionDetails.exception?.description?.split('\n')[0]??m.params.exceptionDetails.text)
        else if(m.method==='Network.responseReceived'&&m.params.response.status>=400&&m.params.response.url.startsWith(origin)&&
          ['Stylesheet','Script','Image','Font','Document'].includes(m.params.type)&&!/favicon\.ico$/.test(m.params.response.url))
          fail('page-missing',label,m.params.response.url.slice(origin.length))
      }
      const send=(method,params={})=>new Promise(done=>{waiting.set(++id,done);socket.send(JSON.stringify({id,method,params}))})
      for(const name of ['Page','Runtime','Network'])await send(name+'.enable')
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
      await send('Page.navigate',{url:origin+'/'+relative(dir,file).split(sep).map(encodeURIComponent).join('/')})
      await Promise.race([load,delay(15000)])
      await delay(800)
      const {result}=await Promise.race([send('Runtime.evaluate',{returnByValue:true,expression:`(()=>{const p=document.scrollingElement,b=document.body
        return [p.scrollWidth,p.clientWidth,!!(b&&(b.innerText.trim()||b.querySelector('img,svg,canvas,video,input,button')))]})()`}),delay(10000,{})])
      if(!result?.value)fail('page-error',label,'The page did not respond')
      else{
        const [wide,view,content]=result.value
        if(!content)fail('page-empty',label)
        if(wide>view+1)fail('page-overflow',label,wide+'px wide')
        console.log('Opened '+label)
      }
      socket.close()
      await fetch(debug+'/json/close/'+target.id)
    }
  }finally{
    const gone=new Promise(done=>child.once('exit',done))
    child.kill('SIGKILL')
    await Promise.race([gone,delay(3000)])
    server.close()
    try{rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100})}catch{/* The runner is discarded. */}
  }
}
if(pages.length)try{await openPages()}catch(error){fail('browser-failed',error.message)}
let delivered
try{delivered=JSON.parse(readFileSync(join(root,'ci','delivery.json'),'utf8')).files}catch{/* A manual run checks everything it finds. */}
const inert=/(^|[\\/])(LICENSE|\.gitignore|\.editorconfig|\.gitattributes)$|\.(md|txt|css|json|svg|png|jpe?g|webp|gif|ico|woff2?|csv|csproj|slnx?|toml|lock|map)$|openapi\.ya?ml$/i
for(const file of Array.isArray(delivered)?delivered.map(name=>join(root,name)):files)
  if(!covered.has(file)&&!inert.test(file))fail('not-covered',relative(root,file))
if(!checked)fail('nothing-to-check')
console.log(failed?failed+' checks failed':checked+' checks passed')
process.exitCode=failed?1:0
