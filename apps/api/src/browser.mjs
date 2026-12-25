import {spawn} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {clearFolder} from './artifacts.mjs'
import {atStart} from './page-preview.mjs'
import {serveFiles} from './serve-files.mjs'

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
      // The browser answered that it cannot do this. Without `answered` the browser itself is gone.
      if(m.error)job?.reject(Object.assign(Error('camera'),{answered:true}))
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

// A page that is stuck in its own script never answers. When the Office or the computer stood still, the first timer is
// late and the answer still waits to be read. The short second one starts after that, so a healthy page is not blamed.
export const within=(answer,ms)=>new Promise((resolve,reject)=>{
  let timer=setTimeout(()=>{timer=setTimeout(()=>reject(Error('frozen')),300)},ms)
  answer.then(value=>{clearTimeout(timer);resolve(value)},error=>{clearTimeout(timer);reject(error)})
})

const path=page=>page.split('/').map(encodeURIComponent).join('/')
// An address may hold a lone % sign, which cannot be decoded. It is then read as it is written.
const decoded=text=>{try{return decodeURIComponent(text)}catch{return text}}
// A file has no server to set its limits, so its copy carries them. It cannot reach another program on this computer.
const alone='<meta http-equiv="Content-Security-Policy" content="connect-src file: data: blob:">'

// Chrome may open a connection before a request can be refused. Everything but these addresses goes to a closed door on
// this computer, also other programs on this computer, which Chrome would reach directly by default.
export const only=(...origins)=>['--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>;'+origins.map(o=>o.slice(7)).join(';')]

// The settings of this computer do not decide how a page is judged. Movement is on until somebody asks for less.
export const moving={features:[{name:'prefers-reduced-motion',value:'no-preference'}]}

// files: [{path,content}] that the pages may load.
export async function openSite({files,browser=findBrowser(),signal,limit=100000}){
  if(!browser)throw Error('browser-missing')
  const site=await serveFiles(files),{origin,byName}=site
  let folder='',disk='',ended=false
  const profile=mkdtempSync(join(tmpdir(),'office-camera-'))
  const child=spawn(browser,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions',
    '--disable-background-networking','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-sync','--disable-component-update','--mute-audio','--block-new-web-contents','--hide-scrollbars','--enable-unsafe-swiftshader','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    ...only(origin),'--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',...(process.getuid?.()===0?['--no-sandbox']:[]),'about:blank'],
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
      writeFileSync(file,/\.html?$/i.test(name)?atStart(String(content),alone):content)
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
          const name=decoded(url.slice(home.length).replace(/[?#].*$/s,''))
          if(name!=='favicon.ico'&&!byName.has(name===''||name.endsWith('/')?name+'index.html':name))say('missing file: '+name)
        }else if(disk&&url.startsWith('file:'))say('missing file: '+decoded(url.slice(7)).replace(/^\/[a-z]:(?=\/)/i,'')+'. Use a path that starts from the page, without a slash at its beginning')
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
    await ask('Emulation.setEmulatedMedia',moving)
    return it
  }
  return {tab,origin,async close(){
    if(ended)return
    ended=true
    clearTimeout(timer)
    signal?.removeEventListener('abort',stop)
    // Chrome that closes by itself takes its helpers along. A killed one leaves them writing into its folder for a while.
    void send('Browser.close').catch(()=>{})
    await Promise.race([gone,delay(1500,undefined,{ref:false})])
    stop()
    await gone
    site.close()
    for(const place of [profile,folder])if(place)await clearFolder(place)
  }}
}
