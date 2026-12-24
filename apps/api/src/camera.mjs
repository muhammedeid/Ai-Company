import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {kindOf} from './page-preview.mjs'

// Opens delivered pages in the installed browser and takes pictures, so that the author and the
// reviewers judge what a visitor sees. The page reaches its own files and nothing else.
const views=[
  {name:'desktop',width:1440,height:900,scale:1,mobile:false,most:7},
  {name:'phone',width:390,height:844,scale:2,mobile:true,most:5}
]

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

// Runs inside the page. Only measurements leave it.
const measure=`(()=>{
  const page=document.scrollingElement,wide=page.clientWidth,out=[]
  for(const e of document.body?.querySelectorAll('*')??[]){
    if(out.length>3)break
    const r=e.getBoundingClientRect(),s=getComputedStyle(e)
    if(page.scrollWidth>wide+1&&r.width&&(r.right>wide+1||r.left<-1)&&s.position!=='fixed')out.push(e.tagName.toLowerCase()+(e.id?'#'+e.id:e.classList[0]?'.'+e.classList[0]:''))
  }
  const text=(document.body?.innerText??'').trim(),pictures=[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')).slice(0,4)
  return {height:page.scrollHeight,view:innerHeight,over:page.scrollWidth-wide,out,pictures,empty:!text&&!document.querySelector('img,svg,canvas,video')}
})()`

// Small points that a visitor feels and a busy maker forgets. They are hints for the next round, not failures.
const inspect=`(()=>{
  const name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:e.classList[0]?'.'+e.classList[0]:'')
  const has=q=>!!document.head.querySelector(q),out={missing:[],tiny:[],tight:[],pale:[],cut:[]}
  if(!document.title.trim())out.missing.push('a title')
  if(!has('meta[name=description][content]:not([content=""])'))out.missing.push('a description')
  if(!has('link[rel~=icon]'))out.missing.push('a favicon')
  if(!has('meta[property="og:title"]')||!has('meta[property="og:description"]'))out.missing.push('link-preview (Open Graph) tags')
  if(!document.documentElement.lang)out.missing.push('the lang attribute')
  const board=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true})
  const rgba=color=>{board.clearRect(0,0,1,1);board.fillStyle='#000';board.fillStyle=color;board.fillRect(0,0,1,1);return board.getImageData(0,0,1,1).data}
  const light=c=>{const [r,g,b]=[c[0],c[1],c[2]].map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
  // Only a plain ground is measured. A picture, a gradient or a see-through layer needs an eye.
  const ground=e=>{for(;e;e=e.parentElement){const s=getComputedStyle(e);if(s.backgroundImage!=='none'||s.position==='absolute'||s.position==='fixed'||+s.opacity<1)return;const c=rgba(s.backgroundColor);if(c[3]===255)return c;if(c[3])return}return [255,255,255]}
  const seen=(list,e)=>{const n=name(e);if(list.length<4&&!list.some(x=>x.startsWith(n+' ')))list.push(n+' ');return list.at(-1)?.startsWith(n+' ')}
  // A mask for a line reveal often cuts the tails of letters such as g and y. Only text on one line is measured.
  const sliced=(e,s)=>{
    let box=e
    for(let i=0;box&&i<3&&!/hidden|clip/.test(getComputedStyle(box).overflowY);i++)box=box.parentElement
    if(!box||box===document.body||!/hidden|clip/.test(getComputedStyle(box).overflowY))return false
    const edge=box.getBoundingClientRect().bottom
    board.font=[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(' ')
    return [...e.childNodes].some(n=>{
      if(n.nodeType!==3||!n.data.trim())return false
      const range=document.createRange();range.selectNodeContents(n)
      const rows=[...range.getClientRects()].filter(r=>r.width>1)
      if(rows.length!==1||rows[0].top>=edge)return false
      const m=board.measureText(s.textTransform==='uppercase'?n.data.trim().toUpperCase():n.data.trim())
      return rows[0].bottom-m.fontBoundingBoxDescent+m.actualBoundingBoxDescent>edge+Math.max(1.5,parseFloat(s.fontSize)*.03)
    })
  }
  let left=4000
  for(const e of document.body?.querySelectorAll('*')??[]){
    if(!left--)break
    const r=e.getBoundingClientRect(),s=getComputedStyle(e)
    if(r.width<3||r.height<3||s.visibility!=='visible'||e.closest('[aria-hidden=true],noscript'))continue
    if(innerWidth<500&&e.matches('button,input:not([type=hidden]),select,summary,[role=button]')&&(r.height<24||r.width<24)&&seen(out.tight,e))out.tight[out.tight.length-1]+=Math.round(r.width)+'x'+Math.round(r.height)
    if(![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue
    const scale=e instanceof SVGGraphicsElement?Math.abs(e.getScreenCTM()?.a??1):1,size=parseFloat(s.fontSize)*scale
    if(size<11&&seen(out.tiny,e))out.tiny[out.tiny.length-1]+=size.toFixed(1)+'px'
    if(e instanceof SVGElement)continue
    if(size>=24&&sliced(e,s))seen(out.cut,e)
    const back=ground(e),ink=rgba(s.color)
    if(!back||ink[3]<255)continue
    const [a,b]=[light(back),light(ink)].sort((x,y)=>y-x),ratio=(a+.05)/(b+.05),big=size>=24||size>=18.6&&+s.fontWeight>=700
    if(ratio<(big?3:4.5)-.05&&seen(out.pale,e))out.pale[out.pale.length-1]+=ratio.toFixed(1)+':1'
  }
  return out
})()`

// A site that the owner brings can hold pictures. The preview of a delivery keeps to text files.
const images={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',ico:'image/x-icon'}

// files: [{path,content}] served to the page. Pictures go to the folder `out`.
export async function photograph({files,pages,out,browser=findBrowser(),signal,limit=100000}){
  if(!browser)throw Error('browser-missing')
  mkdirSync(out,{recursive:true})
  const byName=new Map(files.map(f=>[f.path,f.content]))
  let origin=''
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
    '--disable-background-networking','--disable-sync','--disable-component-update','--mute-audio','--block-new-web-contents','--hide-scrollbars','--enable-unsafe-swiftshader','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    // Chrome may open a connection before a request can be refused. Everything outside goes to a closed door on this computer.
    '--proxy-server=http://127.0.0.1:9','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',...(process.getuid?.()===0?['--no-sandbox']:[]),'about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true})
  const gone=new Promise(resolve=>child.on('close',resolve))
  const stop=()=>child.kill('SIGKILL')
  const timer=setTimeout(stop,limit)
  signal?.addEventListener('abort',stop,{once:true})
  const pictures=[],findings=[],polish=[]
  const report=(page,view,text)=>{
    const line=page+' ('+view+'): '+String(text).replaceAll(origin,'').replace(/\s+/gu,' ').slice(0,240)
    if(findings.length<24&&!findings.includes(line))findings.push(line)
  }
  try{
    const {send,listen}=connect(child)
    // The first picture of a family of pages explains it. Later pages need fewer.
    for(const [at,page] of pages.slice(0,3).entries())for(const view of views){
      const {targetId}=await send('Target.createTarget',{url:'about:blank'})
      const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
      const ask=(method,params)=>send(method,params,sessionId)
      let loaded
      const ready=new Promise(resolve=>{loaded=resolve})
      const off=listen(({method,params,sessionId:from})=>{
        if(from!==sessionId)return
        if(method==='Page.loadEventFired')loaded()
        else if(method==='Page.javascriptDialogOpening')void ask('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{})
        else if(method==='Runtime.exceptionThrown')report(page,view.name,'script error: '+(params.exceptionDetails.exception?.description??params.exceptionDetails.text))
        else if(method==='Runtime.consoleAPICalled'&&params.type==='error')report(page,view.name,'console error: '+params.args.map(a=>a.value??a.description??'').join(' '))
        else if(method==='Fetch.requestPaused'){
          const {requestId,request:{url}}=params
          const own=url.startsWith(origin+'/')
          if(own){
            let name=new URL(url).pathname.slice(1)
            try{name=decodeURIComponent(name)}catch{/* Reported as it is written. */}
            if(name!=='favicon.ico'&&!byName.has(name===''||name.endsWith('/')?name+'index.html':name))report(page,view.name,'missing file: '+name)
          }else report(page,view.name,'asks for an outside address, which never loads: '+url.slice(0,120))
          void ask(own?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(own?{}:{errorReason:'BlockedByClient'})}).catch(()=>{})
        }else if(method==='Log.entryAdded'&&params.entry.source==='security')report(page,view.name,'blocked: '+params.entry.text)
      })
      for(const name of ['Page','Runtime','Log'])await ask(name+'.enable')
      await ask('Fetch.enable',{patterns:[{urlPattern:'*'}]})
      await ask('Emulation.setDeviceMetricsOverride',{width:view.width,height:view.height,deviceScaleFactor:view.scale,mobile:view.mobile})
      if(view.mobile)await ask('Emulation.setTouchEmulationEnabled',{enabled:true})
      await ask('Emulation.setFocusEmulationEnabled',{enabled:true})
      const shot=async(step,about)=>{
        const {data}=await ask('Page.captureScreenshot',{format:'jpeg',quality:80})
        const name=(at+1)+'-'+view.name+'-'+step+'.jpg'
        writeFileSync(join(out,name),Buffer.from(data,'base64'))
        pictures.push({name,page,view:view.name,about})
      }
      const value=async expression=>(await ask('Runtime.evaluate',{expression,returnByValue:true})).result.value
      await ask('Page.navigate',{url:origin+'/'+page.split('/').map(encodeURIComponent).join('/')})
      await Promise.race([ready,delay(12000,undefined,{ref:false})])
      // Two early moments show the opening motion. The settled page follows.
      const motion=at===0&&!view.mobile
      if(motion){
        await delay(150);await shot('0a','just after loading')
        await delay(500);await shot('0b','half a second later')
      }
      await delay(2200)
      const {height,view:tall,over,out:wide,pictures:broken,empty}=await value(measure)
      if(empty)report(page,view.name,'the page is empty')
      if(over>1)report(page,view.name,'the page is '+over+'px wider than the screen because of '+(wide.join(', ')||'its content'))
      for(const name of broken)report(page,view.name,'picture does not load: '+name)
      // The page may break this measurement. Its pictures matter more.
      const {missing=[],tiny=[],tight=[],pale=[],cut=[]}=await value(inspect).catch(()=>undefined)??{}
      const hint=(rows,text)=>{if(rows.length&&polish.length<12)polish.push((page+' ('+view.name+'): '+text+rows.join(', ')).replace(/\s+/gu,' ').slice(0,240))}
      if(at===0&&!view.mobile)hint(missing,'the page has no ')
      hint(cut.map(n=>n.trim()),'letters whose lower part is cut off by a hidden overflow: ')
      hint(tiny,'text smaller than 11 pixels: ')
      hint(tight,'controls that are hard to touch: ')
      hint(pale,'text that may be too pale on its ground: ')
      const most=at===0?view.most:Math.min(3,view.most),count=Math.min(most,Math.max(1,Math.ceil((height-tall)/(tall*.9))+1))
      for(let i=0;i<count;i++){
        const y=count===1?0:Math.round((height-tall)*i/(count-1))
        if(i){
          // Real scrolling passes every section, so entrance effects run as they do for a visitor.
          await value('scrollTo({top:'+y+',behavior:"instant"})')
          await delay(900)
        }
        await shot(String(i+1),count===1?'the whole page':'scrolled '+Math.round(100*i/(count-1))+'%')
      }
      off()
      await send('Target.closeTarget',{targetId})
    }
  }finally{
    clearTimeout(timer)
    signal?.removeEventListener('abort',stop)
    stop()
    await gone
    server.closeAllConnections()
    server.close()
    try{rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch{/* The system clears its temporary folder later. */}
  }
  return {pictures,findings,polish}
}
