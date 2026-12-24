import {randomUUID} from 'node:crypto'

const types={html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',json:'application/json',
  svg:'image/svg+xml',txt:'text/plain',csv:'text/plain',xml:'text/xml'}
export const kindOf=name=>types[name.split('.').at(-1).toLowerCase()]

// Runs inside the delivered page. It only reports measurements to the Office window.
const probe=`(()=>{
  const say=(kind,value)=>parent.postMessage({officePreview:kind,value},'*')
  // The content policy does not cover WebRTC. This stops ordinary use, not a page built to evade it.
  for(const name of ['RTCPeerConnection','webkitRTCPeerConnection'])Object.defineProperty(window,name,{value:undefined})
  for(const name of ['localStorage','sessionStorage'])try{window[name]}catch{
    const data=new Map()
    Object.defineProperty(window,name,{value:{getItem:k=>data.get(String(k))??null,setItem:(k,v)=>{data.set(String(k),String(v))},removeItem:k=>{data.delete(String(k))},
      clear:()=>data.clear(),key:i=>[...data.keys()][i]??null,get length(){return data.size}}})
  }
  addEventListener('error',e=>{
    const el=e.target
    if(el&&el!==window&&el.tagName)say('missing',String(el.getAttribute('src')||el.getAttribute('href')||el.tagName).slice(0,160))
    else say('error',String(e.message).slice(0,200))
  },true)
  addEventListener('unhandledrejection',e=>say('error',String(e.reason&&e.reason.message||e.reason).slice(0,200)))
  addEventListener('securitypolicyviolation',e=>say('blocked',String(e.blockedURI||e.effectiveDirective).slice(0,160)))
  const size=()=>{
    const page=document.scrollingElement,body=document.body
    if(page&&body)say('size',[page.scrollWidth,page.clientWidth,!!(body.innerText.trim()||body.querySelector('img,svg,canvas,video,input,button'))])
  }
  addEventListener('load',()=>{size();setTimeout(size,700)})
  addEventListener('resize',size)
  addEventListener('click',()=>setTimeout(size,300))
})()`

function instrument(html){
  const tag='<script>'+probe+'</script>'
  // Placed before the page's own scripts, but after the doctype so the page keeps its layout mode.
  for(const place of [/<head(?:\s[^>]*)?>/i,/<html(?:\s[^>]*)?>/i,/<!doctype[^>]*>/i]){
    const found=place.exec(html)
    if(found)return html.slice(0,found.index+found[0].length)+tag+html.slice(found.index+found[0].length)
  }
  return tag+html
}

// Serves one delivery to a sandboxed frame. The random address is the only key and
// it reaches nothing except that delivery's files.
export function pagePreviews({origin,read,now=Date.now,minutes=30,most=20}){
  const open=new Map()
  return {
    create(project,entry,index){
      const name=entry.files[index].path
      if(!/\.html?$/i.test(name))return ''
      const key=randomUUID()
      open.set(key,{project,entry:{id:entry.id,folder:entry.folder,files:structuredClone(entry.files)},expires:now()+minutes*60000})
      while(open.size>most)open.delete(open.keys().next().value)
      return '/preview/'+key+'/'+name
    },
    serve(url){
      const match=/^\/preview\/([a-f0-9-]{36})\/([\w./-]{0,200})(?:\?[^#]*)?$/.exec(url)
      const page=match&&open.get(match[1])
      if(!page)return
      if(page.expires<=now()){open.delete(match[1]);return}
      const name=match[2]===''||match[2].endsWith('/')?match[2]+'index.html':match[2]
      const index=page.entry.files.findIndex(f=>f.path===name),type=kindOf(name)
      if(index<0||!type)return
      let body
      try{body=read(page.project,page.entry,index)}catch{return}
      const base=origin+'/preview/'+match[1]+'/'
      return {type:type+'; charset=utf-8',body:type==='text/html'?instrument(body):body,headers:{
        'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline' "+base+"; style-src 'unsafe-inline' "+base+"; img-src data: blob: "+base+
          "; font-src data: "+base+"; connect-src "+base+"; media-src data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors "+origin+
          "; sandbox allow-scripts allow-forms",
        // The sandboxed page has no origin of its own, so its own files count as cross-origin.
        'Cross-Origin-Resource-Policy':'cross-origin','Access-Control-Allow-Origin':'*'}}
    }
  }
}
