import {setTimeout as delay} from 'node:timers/promises'
import {moving,screens} from './browser.mjs'
import {helper,outside} from './visitor-page.mjs'

// Uses a delivered page as a person does: presses every control, fills every field, walks through it with the
// keyboard and opens it from disk. Only things that a visitor would notice are reported, because the maker spends
// a paid round on them. A doubt is never a report.
const most={controls:60,added:14,groups:4,fields:6,alike:2,kin:12,reloads:24,doubts:6}
const extremes={number:['0','-1','','99999999999'],text:['','W'.repeat(70)],date:['']}
const spoken=value=>value===''?'nothing':value.length>40?'a very long word':JSON.stringify(value)

// One page in one window. `memo` is shared by every window of the same page, so a fault is told once and a control
// that worked in one of them is not doubted in the other.
function enter({site,page,view,names,memo,tried,first,patience,fault,hint,keep}){
  const signals=[],served=new Set(),moments={}
  let tab,world,start,doing='',gone=true,frozen=false,quiet=false,reloads=0,faults=0
  const once=text=>{faults++;if(!memo.said.has(text)){memo.said.add(text);fault(text)}}

  async function renew(){
    tab?.close().catch(()=>{})
    tab=await site.tab(view,(text,{leaves}={})=>{
      if(leaves)return signals.push('away')
      if(quiet)return
      // The camera already reports what goes wrong while the page opens.
      if(!doing)served.add(text)
      else if(!served.has(text))once(doing+': '+(/form-action/.test(text)?'the form goes to an address that this delivery does not have. Handle it in the page and show the result':text))
    })
    tab.listen((method,params)=>{
      if(method==='Runtime.bindingCalled')signals.push(params.payload)
      else if(method==='Page.javascriptDialogOpening')signals.push('dialog')
      else if(method==='Fetch.requestPaused')signals.push('request')
      else if(method==='Page.frameNavigated'&&!params.frame.parentId)gone=true
    })
    await tab.ask('Runtime.addBinding',{name:'officeTell'})
    await tab.ask('Page.addScriptToEvaluateOnNewDocument',{source:outside})
    frozen=false
  }
  async function ask(method,params){
    if(frozen)return undefined
    try{return await tab.ask(method,params,patience)}
    catch(error){
      if(error.message!=='frozen')throw error
      frozen=gone=true
      // The camera tells about a page that never opens.
      if(doing&&!quiet)once(doing+' freezes the page')
    }
  }
  // Every answer of the helper. Nothing comes back when the page has left meanwhile.
  async function call(name,...args){
    if(gone)return undefined
    try{
      const r=await ask('Runtime.evaluate',{expression:'office.'+name+'('+args.map(a=>JSON.stringify(a??null)).join()+')',contextId:world,returnByValue:true,awaitPromise:true})
      if(!r?.exceptionDetails)return r?.result.value
      // Something in this page stops the helper itself. What follows from it was not tried, and nobody may think that it was.
      tried.cut=true
    }catch{
      // Usually the page has just left, and the browser says so a moment later. Anything else broke this part off.
      for(let i=0;!gone&&i<10;i++)await delay(50)
      if(!gone)tried.cut=true
    }
  }
  async function fresh(){
    const before=doing
    doing=''
    reloads++
    if(!tab||frozen)await renew()
    else{
      await tab.ask('Storage.clearDataForOrigin',{origin:site.origin,storageTypes:'local_storage,indexeddb'}).catch(()=>{})
      await tab.ask('Runtime.evaluate',{expression:'sessionStorage.clear()'}).catch(()=>{})
    }
    await tab.open(page)
    const tree=await ask('Page.getFrameTree')
    world=(await ask('Page.createIsolatedWorld',{frameId:tree?.frameTree.frame.id,worldName:'office'}))?.executionContextId
    await ask('Runtime.evaluate',{expression:'globalThis.office=('+helper+')()',contextId:world})
    // Nothing else can be tried on a page that never finishes opening.
    if(frozen){memo.stuck=true;throw Error('frozen')}
    gone=false
    start=await call('start',start?.loops)??start??{odd:[],wide:{over:0},loops:[]}
    if(!memo.opened)for(const o of start.odd){
      if(o.short)once('the page shows '+JSON.stringify(o.word)+' in '+o.at+' before anybody uses it')
      memo.slips.add(o.word+o.at)
    }
    memo.opened=true
    // Sections that wait for a visitor to arrive are shown before anything is counted.
    if((await call('faded'))?.length)await call('walk')
    doing=before
  }

  const touch=(type,touchPoints)=>ask('Input.dispatchTouchEvent',{type,touchPoints})
  const mouse=(type,x,y,more={})=>ask('Input.dispatchMouseEvent',{type,x,y,...more})
  const hitKey=async(key,windowsVirtualKeyCode,text)=>{
    for(const type of ['keyDown','keyUp'])await ask('Input.dispatchKeyEvent',{type,key,code:key===' '?'Space':key,windowsVirtualKeyCode,...(text&&type==='keyDown'?{text}:{})})
  }
  // `seen` is an effect outside the control itself. A button may also only change its own face.
  async function outcome(steps){
    const r=await call('after',signals.length?1:steps)
    if(!r)return {alive:true,seen:true,left:true,signals:[...signals]}
    const seen=!!(r.count||r.url||r.scrolled||r.focus||signals.length)
    return {...r,signals:[...signals],seen,alive:seen||r.own}
  }
  // Presses like a person and returns what a visitor could notice.
  const aim=async c=>{
    const spot=await call('aim',c.key,c.kin,c.name)??{is:'gone'}
    if(spot.key)c.key=spot.key
    return spot
  }
  async function press(c,steps=3){
    const spot=await aim(c)
    if(spot.is!=='ready')return spot
    const {x,y}=spot,button={button:'left',clickCount:1}
    if(!view.mobile){await mouse('mouseMoved',x,y);await call('calm',400)}
    await call('brace',c.key)
    signals.length=0
    if(view.mobile){await touch('touchStart',[{x,y}]);await touch('touchEnd',[])}
    else{await mouse('mousePressed',x,y,button);await mouse('mouseReleased',x,y,button)}
    return {is:'pressed',...await outcome(steps)}
  }
  function judge(r){
    if(r.left)return
    for(const o of r.odd.filter(o=>!memo.slips.has(o.word+o.at)).slice(0,2)){
      memo.slips.add(o.word+o.at)
      once(doing+' shows '+JSON.stringify(o.word)+' in '+o.at)
    }
    if(r.wide.over>1&&r.wide.before<=1)once(doing+' makes the page '+r.wide.over+'px wider than the screen because of '+(r.wide.out.join(', ')||'its content'))
  }
  // The two most telling moments are kept as pictures and judged like the first screen: the answer of the largest
  // form, and the largest thing that a press opened. A later page keeps one of them.
  async function picture(slot,r,name,weight){
    if(r.left||!r.count||!(weight>(moments[slot]??0))||!first&&!moments[slot]&&Object.keys(moments).length)return
    moments[slot]=weight
    await call('show',r.top-(view.height-Math.min(r.tall,view.height))/2)
    await delay(120)
    await keep(tab,slot,'after '+doing,name)
  }

  async function fill(f,value=f.usual){
    const how=await call('enter',f.key,value,f.keys)
    if(how==='keys'){
      await ask('Input.insertText',{text:value})
      await call('changed',f.key)
    }
    return !!how
  }
  async function send(g){
    if(g.use)return press(g.use)
    await call('brace','')
    signals.length=0
    await hitKey('Enter',13,'\r')
    return {is:'pressed',...await outcome(3)}
  }
  async function fields(time){
    await fresh()
    const until=Date.now()+time
    for(const g of (await call('groups')??[]).slice(0,most.groups)){
      if(Date.now()>until)break
      const list=g.fields.slice(0,most.fields*2),after=g.use?' and pressing '+g.use.about:'',all=async()=>{let n=0;for(const f of list)if((f.kind!=='tick'||f.needed)&&await fill(f))n++;return n}
      doing='filling the fields'+after
      const filled=await all()
      let r=await send(g)
      if(r.is==='pressed'){judge(r);await picture('u1',r,g.use?.name??'',list.length)}
      tried[view.name].fields+=filled
      if(view.mobile)continue
      for(const f of list.filter(f=>extremes[f.kind]).slice(0,most.fields))for(const value of extremes[f.kind]){
        if(Date.now()>until||reloads>=most.reloads)break
        doing='typing '+spoken(value)+' in '+f.about+after
        // A form that made way for its result comes back with the page.
        for(let again=0;again<2;again++){
          if(again||gone){await fresh();await all()}
          r=await fill(f,value)?await send(g):{is:'gone'}
          if(r.is==='pressed')break
        }
        if(r.is==='pressed')judge(r)
        await fill(f)
      }
    }
  }

  // Reaches a control again on a fresh page, through the ones that had to be pressed before it.
  async function reach(c){
    await fresh()
    for(const step of c.trail)await press(step)
  }
  const pixels=async()=>(await ask('Page.captureScreenshot',{format:'png',optimizeForSpeed:true}))?.data
  // A new address alone shows a visitor nothing, and a menu button that only changes itself opened nothing.
  const works=(c,r)=>r.is!=='pressed'||r.left||c.saves||(c.kind==='anchor'?r.count>0||r.scrolled||r.focus||r.signals.length>0:c.opens?r.seen:r.alive)
  // One press without any effect proves little: a list may already have this order, and "Reset" has nothing to reset
  // yet. So the neighbours are pressed first, then the control twice, and once more after the fields are filled.
  // The last press also compares the picture.
  async function dead(c,queue){
    await reach(c)
    const home=k=>k.split('>').slice(0,-1).join('>')
    const near=queue.filter(q=>q!==c&&!q.freezes&&['press','empty','anchor'].includes(q.kind)&&(home(q.key)===home(c.key)||home(home(q.key))===home(home(c.key)))).slice(0,4)
    // They were judged when their own turn came.
    quiet=true
    for(const other of near){await press(other,1);if(gone)await reach(c)}
    quiet=false
    if(works(c,await press(c,5))||works(c,await press(c,2)))return false
    for(const g of (await call('groups')??[]).slice(0,2))for(const f of g.fields.slice(0,most.fields))if(f.kind!=='tick')await fill(f)
    // The mark of the last field would change the picture by itself.
    await call('leave')
    const spot=await aim(c)
    if(spot.is!=='ready')return false
    if(!view.mobile)await mouse('mouseMoved',spot.x,spot.y)
    await call('calm',700)
    const before=await pixels()
    if(works(c,await press(c,5)))return false
    if(c.opens)return !await call('stirred')
    await delay(500)
    return await pixels()===before
  }
  async function controls(time){
    await fresh()
    const until=Date.now()+time
    const queue=(await call('list')??[]).map(c=>({...c,trail:[]})),known=new Set(queue.map(c=>c.key)),alike=new Map(),mute=[],nowhere=[],elsewhere=new Set()
    const again=word=>{const n=alike.get(word)??0;alike.set(word,n+1);return n}
    for(let i=0;i<queue.length;i++){
      const c=queue[i]
      if(c.kind==='page'){if(!names.has(c.to===''||c.to.endsWith('/')?c.to+'index.html':c.to))elsewhere.add(c.about+' leads to '+c.to);continue}
      if(['field','away'].includes(c.kind)||c.kind==='anchor'&&!c.lost)continue
      // Rows of one list repeat the same buttons.
      if(again(c.kin+'|'+c.name.replace(/\d+/g,''))>=most.alike||again(c.kin)>=most.kin)continue
      if(Date.now()>until||tried[view.name].controls>=most.controls||reloads>=most.reloads){tried[view.name].left++;continue}
      doing='pressing '+c.about
      const before=faults
      let r=await press(c)
      if(!['pressed','disabled'].includes(r.is)){
        await reach(c)
        r=await press(c)
        if(r.is==='covered'){
          // An opening curtain may need a moment more.
          await delay(1500)
          r=await press(c)
        }
        if(r.is==='covered')once(c.about+' cannot be pressed, because '+r.by+' lies over it')
      }
      if(r.is!=='pressed'){if(!['disabled','covered'].includes(r.is))tried[view.name].left++;continue}
      tried[view.name].controls++
      c.freezes=frozen
      judge(r)
      if(c.kind==='mouse'){if(r.seen&&!view.mobile)(c.drawn?hint:once)(c.about+' works with a mouse only. It is not a button or a link, so a keyboard cannot reach it')}
      else if(c.kind==='empty'){if(!r.count&&!r.focus&&!r.signals.length)nowhere.push(c.about)}
      // A script error already explains a button that does nothing.
      else if(!works(c,r)){if(faults===before&&!memo.sound.has(c.key))mute.push(c)}
      else{
        memo.sound.add(c.key)
        c.custom=!c.native&&!view.mobile
      }
      await picture('u2',r,c.name,r.weight)
      if(!r.left&&c.trail.length<2){
        const added=(await call('list')??[]).filter(n=>!known.has(n.key)).slice(0,most.added)
        for(const n of added)known.add(n.key)
        queue.splice(i+1,0,...added.map(n=>({...n,trail:[...c.trail,c]})))
      }
    }
    if(nowhere.length)hint('links that lead nowhere yet: '+nowhere.slice(0,4).join(', '))
    if(elsewhere.size)hint([...elsewhere].slice(0,3).join(', ')+'. That page is not in this delivery')
    const last=Math.max(until,Date.now())+time*.6
    for(const c of mute.filter(c=>!memo.sound.has(c.key)).slice(0,most.doubts)){
      if(Date.now()>last)break
      doing='pressing '+c.about
      if(await dead(c,queue))once(c.kind==='anchor'?'the link '+c.about+' leads to #'+c.lost+', which is not on the page':
        c.about+(c.opens?' says that it opens something, but nothing appears':' does nothing when it is pressed'))
    }
    for(const c of queue.filter(c=>c.custom).slice(0,4)){
      if(Date.now()>last)break
      await reach(c)
      doing='using the keyboard on '+c.about
      if((await aim(c)).is!=='ready')continue
      await call('brace',c.key)
      signals.length=0
      if(!await call('focus',c.key)){once(c.about+' cannot be reached with the keyboard');continue}
      // A tab may already open when it is reached. Scrolling alone says nothing: the Space key does it everywhere.
      const reacts=r=>r.left||r.count>0||r.own||r.url||r.focus||r.signals.length>0
      let alive=reacts(await outcome(2))
      for(const [key,code,text] of [['Enter',13,'\r'],[' ',32,' '],...(c.roving?[['ArrowRight',39],['ArrowLeft',37],['ArrowDown',40]]:[])])if(!alive){
        await call('brace',c.key)
        signals.length=0
        await hitKey(key,code,text)
        alive=reacts(await outcome(4))
      }
      if(!alive)once(c.about+' does not react to the Enter or Space key')
    }
  }

  async function keyboard(){
    await fresh()
    const all=await call('tabbable')??[],reached=new Set(),dull=[]
    await call('rest')
    doing='moving with the Tab key'
    let around=false,last='',stays=0
    for(let i=0;i<Math.min(all.length+20,90);i++){
      await hitKey('Tab',9)
      await delay(45)
      const at=await call('stop')
      if(!at)return
      if(!at.key||reached.has(at.key)&&at.key!==last){
        if(reached.size){around=true;break}
        continue
      }
      stays=at.key===last?stays+1:0
      if(stays>(at.many?9:2))return once('the keyboard cannot leave '+at.about)
      last=at.key
      reached.add(at.key)
      if(at.plain)dull.push(at.about)
    }
    tried.keyboard+=reached.size
    if(dull.length)hint('no visible sign when the keyboard reaches: '+dull.slice(0,4).join(', '))
    const missed=around?all.filter(c=>!reached.has(c.key)):[]
    if(missed.length)hint('the Tab key does not stop at: '+missed.slice(0,4).map(c=>c.about).join(', '))
  }

  // Some visitors switch movement off. Words that wait for an effect must not stay hidden from them.
  async function motion(){
    await fresh()
    const usual=new Set((await call('walk')??[]).map(x=>x.key)),media=set=>tab.ask('Emulation.setEmulatedMedia',set)
    await media({features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await fresh()
    const missing=(await call('walk')??[]).filter(x=>!usual.has(x.key))
    if(missing.length)once('with reduced motion these words never appear: '+missing.slice(0,3).map(x=>x.about).join(', '))
    await media(moving)
    tried.motion=true
  }

  // The owner opens the files from a folder, where Chrome refuses modules and local requests.
  async function disk(){
    if(!start)await fresh()
    const alone=[],other=await site.tab(view,text=>alone.push(text))
    try{
      await other.open(page,{fromDisk:true})
      await delay(1000)
    }finally{await other.close().catch(()=>{})}
    tried.disk=true
    const from='opened from disk, without a server: '
    // Everything else that goes wrong there follows from a script that did not run.
    if(alone.some(text=>/CORS policy|type="?module/i.test(text)))return once(from+'a script does not run, because Chrome refuses modules and local requests there. Load classic scripts with defer, in the order they need')
    for(const text of alone.filter(text=>/^(missing file|script error)/.test(text)&&!served.has(text)).slice(0,3))once(from+text)
  }
  return {fields,controls,keyboard,motion,disk,close:()=>tab?.close().catch(()=>{})}
}

// site: an open closed browser. fault(page,view,text) and hint(page,view,text) tell what was found.
// keep(tab,page,view,slot,about,name) takes a picture of a moment. Returns what was really tried.
// A page that does not answer for `patience` is frozen for its visitor too. A slow computer may need a higher `pace`.
export async function tryPages({site,files,pages,fault,hint,keep=async()=>{},disk=true,patience=9000,pace=1}){
  const names=new Set(files.map(f=>f.path)),memos=pages.map(()=>({said:new Set(),slips:new Set(),sound:new Set()}))
  const tried={desktop:{controls:0,fields:0,left:0},phone:{controls:0,fields:0,left:0},keyboard:0}
  const still=files.some(f=>typeof f.content==='string'&&f.content.includes('prefers-reduced-motion'))
  const visit=async(at,view,parts)=>{
    const page=pages[at],visitor=enter({site,page,view,names,memo:memos[at],tried,first:!at,patience,fault:text=>fault(page,view.name,text),hint:text=>{if(!memos[at].said.has(text)){memos[at].said.add(text);hint(page,view.name,text)}},
      keep:(tab,slot,about,name)=>keep(tab,page,view.name,slot,about,name)})
    // One part that breaks does not end the others.
    for(const [part,time] of parts)if(!memos[at].stuck)try{await visitor[part](time*pace/(at?2:1))}catch{tried.cut=true}
    await visitor.close()
  }
  // Two visitors work side by side: one with a mouse, and one with a finger who then takes the keyboard.
  await Promise.all([
    (async()=>{for(const at of pages.keys())await visit(at,screens.desktop,[['fields',8000],['controls',20000]])})(),
    (async()=>{for(const at of pages.keys()){
      await visit(at,screens.phone,[['fields',4000],['controls',18000]])
      await visit(at,screens.desktop,[['keyboard'],...(still?[['motion']]:[]),...(disk?[['disk']]:[])])
    }})()])
  return tried
}
