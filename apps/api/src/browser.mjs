import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {kindOf} from './page-preview.mjs'

// Opens delivered pages in the installed browser. A page reaches its own files and nothing else.
export const screens={desktop:{name:'desktop',width:1440,height:900,scale:1,mobile:false},phone:{name:'phone',width:390,height:844,scale:2,mobile:true}}
export function findBrowser(){
  const {CHROME_PATH,ProgramFiles,LOCALAPPDATA}=process.env,x86=process.env['ProgramFiles(x86)']
  const places=process.platform==='win32'?[ProgramFiles,x86,LOCALAPPDATA].filter(Boolean).flatMap(d=>
    [join(d,'Google','Chrome','Application','chrome.exe'),join(d,'Microsoft','Edge','Application','msedge.exe')]):
    ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/opt/pw-browsers/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  return [CHROME_PATH,...places].find(file=>file&&existsSync(file))??''
}

function connect(child){
  const waiting=new Map(),listeners=new Set()
  let next=0,rest='',closed=false
  const end=()=>{closed=true;for(const {reject} of waiting.values())reject(Error('camera'));waiting.clear()}
  child.on('exit',end)
  child.on('error',end)
  child.stdio[3].on('error',()=>{})
  child.stdio[4].on('error',()=>{})
  child.stdio[4].setEncoding('utf8').on('data',chunk=>{
    const parts=(rest+chunk).split('\0')
    rest=parts.pop()
    for(const text of parts){
      let m
      try{m=JSON.parse(text)}catch{continue}
      // A page chooses its own names and messages. None of them may stop the Office.
      if(!m.id){for(const listen of listeners)try{listen(m)}catch{/* This one message is skipped. */}continue}
      const job=waiting.get(m.id)
      waiting.delete(m.id)
      if(m.error)job?.reject(Error('camera'))
      else job?.resolve(m.result)
    }
  })
  return {listen:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},
    send:(method,params={},sessionId)=>new Promise((resolve,reject)=>{
      if(closed)return reject(Error('camera'))
      waiting.set(++next,{resolve,reject})
      child.stdio[3].write(JSON.stringify({id:next,method,params,...(sessionId?{sessionId}:{})})+'\0')
    })}
}

// A page that is stuck in its own script never answers.
const within=(answer,ms)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('frozen')),ms)
  answer.then(value=>{clearTimeout(timer);resolve(value)},error=>{clearTimeout(timer);reject(error)})
})

// A site that the owner brings can hold pictures. The preview of a delivery keeps to text files.
const images={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',ico:'image/x-icon'}
const path=page=>page.split('/').map(encodeURIComponent).join('/')

// files: [{path,content}] that the pages may load.
export async function openSite({files,browser=findBrowser(),signal,limit=100000}){
  if(!browser)throw Error('browser-missing')
  const byName=new Map(files.map(f=>[f.path,f.content]))
  let origin='',folder='',disk='',ended=false
  const server=createServer((req,res)=>{
    let name=''
    try{name=decodeURIComponent(new URL(req.url,'http://x').pathname).slice(1)}catch{/* Answered as missing. */}
    if(name===''||name.endsWith('/'))name+='index.html'
    const type=kindOf(name)??images[name.split('.').at(-1).toLowerCase()]
    if(req.headers.host!==origin.slice(7)||!type||!byName.has(name)){res.statusCode=404;return res.end()}
    // The same limits as the preview that the owner opens.
    res.writeHead(200,{'Content-Type':type.startsWith('image/')?type:type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':
      "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src data: blob:; base-uri 'none'; form-action 'none'"})
    res.end(byName.get(name))
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  origin='http://127.0.0.1:'+server.address().port
  const profile=mkdtempSync(join(tmpdir(),'office-camera-'))
  const child=spawn(browser,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions',
    '--disable-background-networking','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-sync','--disable-component-update','--mute-audio','--block-new-web-contents','--hide-scrollbars','--enable-unsafe-swiftshader','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    // Chrome may open a connection before a request can be refused. Everything outside goes to a closed door on this computer.
    '--proxy-server=http://127.0.0.1:9','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',...(process.getuid?.()===0?['--no-sandbox']:[]),'about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true})
  const gone=new Promise(resolve=>child.on('close',resolve))
  const stop=()=>child.kill('SIGKILL')
  const timer=setTimeout(stop,limit)
  signal?.addEventListener('abort',stop,{once:true})
  const {send,listen}=connect(child)

  // The same files as an owner opens them: from a folder, without a server.
  function unpack(){
    if(disk)return disk
    folder=mkdtempSync(join(tmpdir(),'office-site-'))
    for(const [name,content] of byName){
      const file=join(folder,...name.split('/'))
      mkdirSync(dirname(file),{recursive:true})
      writeFileSync(file,content)
    }
    return disk=pathToFileURL(folder).href+'/'
  }

  // One page in one window with its own storage, so that several can work side by side.
  // `tell` hears what goes wrong, and `leaves` marks a page that goes to another address.
  async function tab({width,height,scale=1,mobile=false},tell=()=>{}){
    const {browserContextId}=await send('Target.createBrowserContext')
    await send('Browser.setDownloadBehavior',{behavior:'deny',browserContextId})
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true})
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
    const ask=(method,params,ms=20000)=>within(send(method,params,sessionId),ms),listeners=new Set()
    let loaded=()=>{}
    const it={ask,tell,listen:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},
      value:async(expression,contextId)=>(await ask('Runtime.evaluate',{expression,returnByValue:true,...(contextId?{contextId}:{})})).result.value,
      async open(page,{fromDisk=false}={}){
        const ready=new Promise(resolve=>{loaded=resolve})
        await ask('Page.navigate',{url:(fromDisk?unpack():origin+'/')+path(page)})
        // Everything comes from this computer, so a page that needs longer is stuck.
        return Promise.race([ready.then(()=>true),delay(12000,false,{ref:false})])
      },
      async close(){off();await within(send('Target.disposeBrowserContext',{browserContextId}),5000)}}
    const say=(text,about={})=>it.tell(String(text).replaceAll(origin,'').replaceAll(disk||'\0','').replace(/\s+/gu,' '),about)
    const off=listen(({method,params,sessionId:from})=>{
      if(from!==sessionId)return
      if(method==='Page.loadEventFired')loaded()
      else if(method==='Page.javascriptDialogOpening')void ask('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{})
      else if(method==='Runtime.exceptionThrown')say('script error: '+(params.exceptionDetails.exception?.description??params.exceptionDetails.text))
      else if(method==='Runtime.consoleAPICalled'&&params.type==='error')say('console error: '+params.args.map(a=>a.value??a.description??'').join(' '))
      else if(method==='Fetch.requestPaused'){
        const {requestId,resourceType,request:{url}}=params
        const home=[origin+'/',disk].find(base=>base&&url.startsWith(base))
        if(home){
          let name=url.slice(home.length).replace(/[?#].*$/s,'')
          try{name=decodeURIComponent(name)}catch{/* Reported as it is written. */}
          if(name!=='favicon.ico'&&!byName.has(name===''||name.endsWith('/')?name+'index.html':name))say('missing file: '+name)
        }else if(disk&&url.startsWith('file:'))say('missing file: '+decodeURI(url.slice(7))+'. Use a path that starts from the page, without a slash at its beginning')
        else say('asks for an outside address, which never loads: '+url.slice(0,120),{leaves:resourceType==='Document'})
        void ask(home?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(home?{}:{errorReason:resourceType==='Document'?'Aborted':'BlockedByClient'})}).catch(()=>{})
      }else if(method==='Log.entryAdded'&&(params.entry.source==='security'||disk&&params.entry.level==='error'))say('blocked: '+params.entry.text)
      for(const fn of listeners)fn(method,params)
    })
    for(const name of ['Page','Runtime','Log'])await ask(name+'.enable')
    await ask('Fetch.enable',{patterns:[{urlPattern:'*'}]})
    await ask('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile})
    if(mobile)await ask('Emulation.setTouchEmulationEnabled',{enabled:true})
    await ask('Emulation.setFocusEmulationEnabled',{enabled:true})
    return it
  }
  return {tab,origin,async close(){
    if(ended)return
    ended=true
    clearTimeout(timer)
    signal?.removeEventListener('abort',stop)
    stop()
    await gone
    server.closeAllConnections()
    server.close()
    for(const place of [profile,folder])if(place)try{rmSync(place,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch{/* The system clears its temporary folder later. */}
  }}
}
