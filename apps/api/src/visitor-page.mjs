// The part of the visitor that lives inside a page. Everything here is sent to the browser as text.

// Runs in the page before its own scripts. It tells the Office about effects that leave no trace on the page.
export const outside=`(()=>{
  const tell=globalThis.officeTell
  delete globalThis.officeTell
  const soft=new Proxy(function(){},{get:(_,k)=>k===Symbol.toPrimitive?()=>'':k==='then'?undefined:soft,apply:()=>soft,set:()=>true})
  const put=(o,k,value)=>{try{Object.defineProperty(o,k,{value,writable:true,configurable:true})}catch{}}
  const before=(o,k,word)=>{const run=o?.[k];if(run)put(o,k,function(...args){tell(word);return Reflect.apply(run,this,args)})}
  put(window,'print',()=>tell('print'))
  put(window,'open',()=>{tell('open');return soft})
  if(window.Clipboard)for(const k of ['write','writeText'])put(Clipboard.prototype,k,async()=>tell('copy'))
  if(navigator.share)put(Navigator.prototype,'share',async()=>tell('share'))
  before(Document.prototype,'execCommand','command')
  before(URL,'createObjectURL','file')
  before(Storage.prototype,'setItem','store')
  before(HTMLMediaElement.prototype,'play','sound')
  before(window.AudioNode?.prototype,'connect','sound')
  before(window.SpeechSynthesis?.prototype,'speak','sound')
  before(Element.prototype,'requestFullscreen','fullscreen')
  document.addEventListener('invalid',()=>tell('invalid'),true)
})()`

// Lives in a world of its own beside the page, so neither one can disturb the other. It only reads and points.
export function helper(){
  const typed='input:not([type=hidden],[type=button],[type=submit],[type=reset],[type=image],[type=file],[type=color]),select,textarea'
  const plain='input[type=button],input[type=submit],input[type=reset],input[type=image]'
  const press='button,summary,'+plain+',[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=option],[role=link],[onclick]'
  const controls=[press,typed,'a[href]','[contenteditable=true]'].join()
  // One Tab stop stands for all of these. The arrow keys move between them.
  const roving='[role=tab],[role=radio],[role=option],[role=menuitem],[role=treeitem],[role=gridcell],[role=toolbar] *,[role=menubar] *,input[type=radio]'
  const wait=ms=>new Promise(done=>setTimeout(done,ms))
  const clean=(s,n=40)=>String(s??'').replace(/\s+/gu,' ').trim().slice(0,n)
  const box=e=>e.getBoundingClientRect()
  const shown=e=>{const r=box(e);return r.width>=3&&r.height>=3&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})}
  // A styled label often stands for a hidden input.
  const stand=e=>shown(e)?e:[...e.labels??[]].find(shown)
  const tag=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:e.classList[0]?'.'+e.classList[0]:'')
  const words=e=>clean(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||e.innerText||e.getAttribute('placeholder')||e.getAttribute('title')||(e.matches(plain)?e.value:'')||
    e.querySelector('img[alt]')?.alt||e.querySelector('title')?.textContent||e.getAttribute('name'))
  const about=e=>{const text=words(e);return text?'"'+text+'" ('+tag(e)+')':tag(e)}
  const only=id=>!!id&&document.querySelectorAll('#'+CSS.escape(id)).length===1
  const key=e=>{
    const out=[]
    for(let p=e;p&&p!==document.documentElement;p=p.parentElement){
      if(only(p.id)){out.unshift('#'+CSS.escape(p.id));break}
      out.unshift(p.localName.replace(/[^\w-]/g,'\\$&')+':nth-of-type('+([...p.parentElement?.children??[p]].filter(x=>x.localName===p.localName).indexOf(p)+1)+')')
    }
    return out.join('>')
  }
  const get=k=>{try{return document.querySelector(k)}catch{return null}}
  const kin=e=>[e,e.parentElement,e.parentElement?.parentElement].map(x=>x?x.localName+'.'+[...x.classList].sort().join('.'):'').join('<')

  function link(e){
    const raw=e.getAttribute('href').trim()
    if(!raw||raw==='#'||/^javascript:/i.test(raw))return {kind:'empty'}
    if(e.hasAttribute('download')||/^(blob|data):/i.test(raw))return {kind:'press'}
    let to
    try{to=new URL(e.href)}catch{return {kind:'away'}}
    if(to.protocol!==location.protocol||to.host!==location.host)return {kind:'away'}
    if(to.pathname===location.pathname&&to.hash){
      let id=to.hash.slice(1)
      try{id=decodeURIComponent(id)}catch{/* Read as it is written. */}
      return {kind:'anchor',lost:id==='top'||document.getElementById(id)||document.getElementsByName(id)[0]?'':id}
    }
    let page=to.pathname
    try{page=decodeURI(page)}catch{/* Read as it is written. */}
    return {kind:'page',to:page.slice(1)}
  }
  // Everything that a visitor can press or fill at this moment.
  function list(){
    const out=[],add=(e,more)=>out.push({key:key(e),about:about(e),name:words(e),kin:kin(e),...more})
    for(const e of document.querySelectorAll(controls)){
      if(e.matches(':disabled,[aria-disabled=true]')||e.closest('[inert],[aria-hidden=true]')||!stand(e))continue
      if(e.matches('a[href]')&&!e.matches(press))add(e,link(e))
      else add(e,{kind:e.matches(typed+',[contenteditable=true]')?'field':'press',native:e.matches('button,summary,input,a[href]'),opens:e.hasAttribute('aria-expanded')||e.hasAttribute('aria-haspopup'),saves:e.hasAttribute('download'),roving:e.matches(roving)})
    }
    // Something that invites a click without being a control. A large one is a backdrop, and a drawing explains itself.
    for(const e of document.body.querySelectorAll('*'))
      if(getComputedStyle(e).cursor==='pointer'&&getComputedStyle(e.parentElement).cursor!=='pointer'&&!e.closest(controls+',label,[tabindex],[aria-hidden=true],[inert]')&&!e.matches('canvas,label')&&
        !e.querySelector(controls+',[tabindex]')&&shown(e)&&box(e).width*box(e).height<innerWidth*innerHeight/2)add(e,{kind:'mouse',drawn:e instanceof SVGElement})
    return out
  }

  const traits=['color','backgroundColor','backgroundImage','borderTopColor','borderBottomColor','boxShadow','opacity','transform','fill','stroke','clipPath','filter','textDecorationLine','fontWeight','strokeDashoffset']
  // What can be seen of every element: its place, words, state and paint.
  function look(){
    const seen=new Map()
    let left=6000
    for(const e of [document.documentElement,...document.querySelectorAll('body,body *')]){
      if(!left--)break
      const r=box(e)
      if(r.width<1||r.height<1)continue
      const s=getComputedStyle(e)
      if(s.visibility!=='visible')continue
      let text=''
      for(const n of e.childNodes)if(n.nodeType===3)text+=n.data
      seen.set(e,[Math.round(r.left+scrollX),Math.round(r.top+scrollY),Math.round(r.width),Math.round(r.height),clean(text,300),e.value??'',e.checked??'',e.open??'',...traits.map(t=>s[t])].join('|'))
    }
    return seen
  }
  // Clocks, loops and typing effects change by themselves, so their changes say nothing about a press.
  const noise=new WeakSet()
  function changes(a,b,own,all){
    const mine=e=>!all&&noise.has(e)||own?.contains(e)
    return [...[...b].filter(([e,v])=>a.get(e)!==v&&!mine(e)).map(([e])=>e),...[...a.keys()].filter(e=>!b.has(e)&&!mine(e))]
  }
  async function calm(max=900){
    let a=look()
    for(const end=Date.now()+max;Date.now()<end;){
      await wait(60)
      const b=look()
      if(!changes(a,b).length)return
      a=b
    }
  }
  // The first visit learns what moves. Later ones are told, so they do not wait for it again.
  async function start(known){
    if(known)for(const k of known){const e=get(k);if(e)noise.add(e)}
    else{
      await calm(2600)
      const times=new Map()
      let a=look()
      for(let i=0;i<5;i++){
        await wait(110)
        const b=look()
        for(const e of changes(a,b))times.set(e,(times.get(e)??0)+1)
        a=b
      }
      for(const [e,n] of times)if(n>1)noise.add(e)
    }
    await calm(1500)
    return {odd:odd(),wide:wide(),loops:[...document.querySelectorAll('body,body *')].filter(e=>noise.has(e)).slice(0,400).map(key)}
  }

  // Words that a program writes by mistake.
  const slip=/(?<![\w.$-])(?:NaN|undefined|null|-?Infinity|\[object \w+\]|Invalid Date)(?![\w$-])/
  function odd(){
    const out=[]
    for(const e of document.body.querySelectorAll('*')){
      const text=e.matches('input,textarea,output')&&e.value?e.value:[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join(' ')
      const found=slip.exec(text)?.[0]
      if(found&&!e.matches('script,style,code,pre')&&shown(e))out.push({word:found,at:tag(e),short:clean(text,400).length<=40})
    }
    return out
  }
  function wide(){
    const page=document.scrollingElement,over=page.scrollWidth-page.clientWidth,out=[]
    if(over>1)for(const e of document.body.querySelectorAll('*')){
      const r=box(e)
      if(out.length<3&&r.width&&(r.right>page.clientWidth+1||r.left<-1)&&getComputedStyle(e).position!=='fixed')out.push(tag(e))
    }
    return {over,out}
  }

  let base
  const scrolls=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if(/auto|scroll/.test(s.overflowY+s.overflowX)&&(p.scrollHeight>p.clientHeight+2||p.scrollWidth>p.clientWidth+2))return true}return false}
  const middle=e=>{const r=[...e.getClientRects()].find(r=>r.width>2&&r.height>2)??box(e);return [r.left+r.width/2,r.top+r.height/2,r]}
  // Brings a control into view and finds a point where a press really reaches it.
  async function aim(k,like,name){
    // Some pages invent new ids on every visit.
    const e=get(k)??[...document.querySelectorAll(controls)].find(e=>kin(e)===like&&words(e)===name)
    if(!e)return {is:'gone'}
    if(e.matches(':disabled,[aria-disabled=true]')||getComputedStyle(e).pointerEvents==='none')return {is:'disabled'}
    const at=stand(e)??e
    if(box(at).width<3||box(at).height<3)return {is:'hidden'}
    let [,y]=middle(at)
    if(scrolls(at))at.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
    else if(y<innerHeight*.2||y>innerHeight*.8)scrollTo({top:scrollY+y-innerHeight/2,behavior:'instant'})
    await calm(700)
    // An entrance effect may only begin when its place is reached.
    for(let i=0;i<8&&!shown(at);i++)await wait(150)
    if(!shown(at))return {is:'hidden'}
    let r,x;[x,y,r]=middle(at)
    if(x<0||x>innerWidth||y<0||y>innerHeight)return {is:'outside'}
    const mine=hit=>hit&&(at.contains(hit)||e.contains(hit)||hit.closest('label')?.control===e)
    const points=[[x,y],...[[.2,.5],[.8,.5],[.5,.2],[.5,.8]].map(([h,v])=>[r.left+r.width*h,r.top+r.height*v])]
    const free=points.find(([x,y])=>mine(document.elementFromPoint(x,y)))
    if(free)return {is:'ready',key:key(e),x:free[0],y:free[1]}
    const over=document.elementFromPoint(x,y)
    if(!over||over===document.documentElement||over.contains(at))return {is:'outside'}
    // Slides, stacked cards and the back of a turning card lie over each other on purpose. So does an open dialog.
    let a=at,b=over
    while(a.parentElement&&!a.parentElement.contains(over))a=a.parentElement
    while(b.parentElement&&!b.parentElement.contains(at))b=b.parentElement
    if(a.localName===b.localName&&a.classList[0]===b.classList[0]||over.closest('dialog,[role=dialog],[aria-modal=true]'))return {is:'under'}
    for(let p=at;p;p=p.parentElement)if(getComputedStyle(p).backfaceVisibility==='hidden')return {is:'under'}
    return {is:'covered',by:tag(over)}
  }
  function brace(k){
    const own=k?get(k):null
    base={own,look:look(),over:wide().over,html:own?.outerHTML,url:location.href,x:scrollX,y:scrollY,focus:document.activeElement}
  }
  function result(){
    const now=look(),moved=changes(base.look,now,base.own),focus=document.activeElement,opened=moved.filter(e=>now.has(e)&&!base.look.has(e))
    let top=Infinity,left=Infinity,right=0,bottom=0
    for(const e of opened.length?opened:moved.filter(e=>now.has(e))){
      const r=box(e)
      top=Math.min(top,r.top+scrollY);left=Math.min(left,r.left);right=Math.max(right,r.right);bottom=Math.max(bottom,r.bottom+scrollY)
    }
    const tall=Math.min(bottom-top,innerHeight),broad=Math.min(right,innerWidth)-Math.max(left,0),area=tall>0&&broad>0?tall*broad/(innerWidth*innerHeight):0
    // A dialog or a menu tells more than a new colour of the whole page.
    const weight=opened.some(e=>e.closest('dialog,[role=dialog],[role=menu],nav'))?3+area:opened.length&&area>.08?2+area:area>.25?area:0
    return {count:moved.length,own:base.html!==base.own?.outerHTML,url:location.href!==base.url,scrolled:Math.abs(scrollY-base.y)>4||Math.abs(scrollX-base.x)>4,
      focus:focus!==base.focus&&focus!==base.own&&focus!==document.body,weight,top:Number.isFinite(top)?top:0,tall,odd:odd(),wide:{...wide(),before:base.over}}
  }
  const stirred=()=>changes(base.look,look(),base.own,true).length>0
  // Waits as long as a patient visitor would, and returns as soon as something has happened and come to rest.
  async function after(steps){
    for(const ms of [70,110,200,330,500].slice(0,steps)){
      await wait(ms)
      const r=result()
      if(r.count||r.url||r.scrolled||r.focus||r.own){await calm(700);return result()}
    }
    return result()
  }

  const arabic=()=>/^ar/i.test(document.documentElement.lang)||document.documentElement.dir==='rtl'
  const numeric=e=>/^(number|range)$/.test(e.type)||/numeric|decimal/.test(e.inputMode)
  function usual(e){
    const low=e.min===''||e.min===undefined?NaN:Number(e.min),high=e.max===''||e.max===undefined?NaN:Number(e.max)
    if(numeric(e)){
      if(e.value&&!isNaN(e.value))return e.value
      const step=Number(e.step)||1,n=isNaN(low)?7:low+step
      return String(isNaN(high)?n:Math.min(n,high))
    }
    return {email:'sara@example.com',tel:'01000000000',url:'https://example.com',date:'2026-01-15',time:'09:30','datetime-local':'2026-01-15T09:30',month:'2026-01',week:'2026-W03',password:'Passw0rd-1x'}[e.type]??(arabic()?'سارة علي':'Sara Ali')
  }
  // Fields that belong together, with the button that uses them.
  function groups(){
    const found=new Map()
    for(const e of document.querySelectorAll(typed)){
      if(e.matches(':disabled,[readonly]')||e.closest('[inert],[aria-hidden=true]')||!stand(e))continue
      let home=e.form
      for(let p=e.parentElement,i=0;!home&&p&&p!==document.body&&i<4;p=p.parentElement,i++)if(p.querySelector('button,'+plain))home=p
      home??=e.parentElement
      if(!found.has(home))found.set(home,[])
      found.get(home).push(e)
    }
    return [...found].map(([home,list])=>{
      const use=home.matches('form')&&home.querySelector('[type=submit],button:not([type])')||[...home.querySelectorAll('button,'+plain)].find(b=>b.compareDocumentPosition(list.at(-1))&Node.DOCUMENT_POSITION_PRECEDING)
      return {use:use&&stand(use)&&!use.disabled?{key:key(use),about:about(use),name:words(use)}:null,fields:list.map(e=>({key:key(e),about:about(e),kind:e.matches('select')?'select':/^(checkbox|radio)$/.test(e.type)?'tick':numeric(e)?'number':
        /^(date|time|datetime-local|month|week)$/.test(e.type)?'date':'text',keys:!/^(range|date|time|datetime-local|month|week|number)$/.test(e.type)&&!e.matches('select'),usual:usual(e),needed:e.required}))}
    })
  }
  const fire=(e,...names)=>{for(const n of names)e.dispatchEvent(new Event(n,{bubbles:true}))}
  // Text is typed by the browser itself. This prepares the field, or sets the value where typing means something else.
  function enter(k,text,typing){
    const e=get(k)
    if(!e||!stand(e)||e.disabled)return ''
    if(e.matches('select')){
      const next=[...e.options].find(o=>!o.disabled&&o.value&&!o.selected)
      if(!next)return ''
      e.value=next.value
      fire(e,'input','change')
      return 'done'
    }
    if(e.type==='checkbox'){if(!e.checked)e.click();return 'done'}
    if(e.type==='radio'){e.click();return 'done'}
    e.focus()
    if(typing&&text){e.select?.();return 'keys'}
    e.value=text
    fire(e,'input','change')
    return 'done'
  }

  const paint=['outlineStyle','outlineWidth','outlineColor','boxShadow','borderTopColor','borderTopWidth','borderBottomColor','borderBottomWidth','backgroundColor','backgroundImage','color','textDecorationLine','transform','opacity','filter']
  const mark=e=>[e,...e.labels??[],e.parentElement,e.nextElementSibling].filter(Boolean).map(x=>['','::before','::after'].map(p=>{const s=getComputedStyle(x,p||null);return paint.map(t=>s[t]).join()}).join('|')).join('||')
  let resting
  function rest(){resting=new Map([...document.querySelectorAll(controls)].filter(stand).map(e=>[e,mark(e)]))}
  function stop(){
    const e=document.activeElement
    if(!e||e===document.body||e===document.documentElement)return {key:''}
    // A date field has its own stops for the day, the month and the year.
    return {key:key(e),about:about(e),many:e.matches('[type=date],[type=time],[type=datetime-local],[type=month],[type=week],video,audio,iframe'),plain:!e.matches('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit]),textarea,select')&&resting.has(e)&&resting.get(e)===mark(e)}
  }
  const tabbable=()=>[...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary')].filter(e=>!e.matches(':disabled,'+roving)&&!e.closest('[inert],[aria-hidden=true]')&&stand(e)).map(e=>({key:key(e),about:about(e)}))

  // Words that are on the page but cannot be seen: faded out, or pushed out of the box that shows them.
  function faded(){
    const out=[]
    for(const e of document.body.querySelectorAll('*')){
      const text=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join('').trim(),r=box(e)
      if(text.length<2||r.width<3||r.height<3||e.closest('[aria-hidden=true],[inert],script,style,noscript')||getComputedStyle(e).visibility!=='visible')continue
      let strength=1,cut=false
      for(let p=e;p&&p!==document.body;p=p.parentElement){
        const s=getComputedStyle(p),b=box(p)
        strength*=Number(s.opacity)
        if(p!==e&&/hidden|clip/.test(s.overflowY)&&(r.top>=b.bottom-1||r.bottom<=b.top+1))cut=true
      }
      if(strength<.1||cut)out.push({key:key(e),about:tag(e)+' '+JSON.stringify(clean(text,50))})
    }
    return out
  }
  async function walk(){
    const page=document.scrollingElement
    for(let y=0,i=0;y<page.scrollHeight&&i<14;y+=innerHeight*.75,i++){scrollTo({top:y,behavior:'instant'});await wait(130)}
    await calm(1200)
    const gone=faded()
    scrollTo({top:0,behavior:'instant'})
    return gone
  }
  return {list,start,aim,brace,after,stirred,faded,groups,enter,rest,stop,tabbable,walk,calm,
    changed:k=>{const e=get(k);if(e)fire(e,'change')},focus:k=>{get(k)?.focus();return document.activeElement===get(k)},leave:()=>document.activeElement?.blur(),show:y=>scrollTo({top:Math.max(0,y),behavior:'instant'})}
}
