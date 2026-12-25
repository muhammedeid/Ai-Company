import {setTimeout as delay} from 'node:timers/promises'

// Plays a delivered game for a few seconds, so that its maker and the reviewers see the play and not only its menu.
// A game draws on a canvas, listens to the arrow keys and speaks of playing. Tabs, maps and charts share only a part of that.
const signs=[/<canvas\b|createElement\((['"`])canvas\1/i,/\bArrow(?:Up|Left|Right)\b/,/game|score|لعب|سباق/i]
export function mayPlay(files){
  const code=files.filter(f=>/\.(?:html?|m?js)$/i.test(f.path)&&typeof f.content==='string').map(f=>f.content)
  return signs.every(sign=>code.some(text=>sign.test(text)))
}

const stage=`[...document.querySelectorAll('canvas')].some(c=>{const r=c.getBoundingClientRect();return r.width*r.height>innerWidth*innerHeight*.35&&c.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})})`
// The control that starts the play: one that says so, otherwise the largest one that can be pressed now.
const opener=`(()=>{
  const says=/\\b(?:start|play|race|go|begin|drive|next|continue)\\b|(?<!\\p{L})(?:[اأإ]بد[اأ]|يلا|[اإ]نطلق|[اإ]?لعب|العب|سوق|كمل|كمّل|التالي)(?!\\p{L})/iu,more=/\\b(?:again|pause|sound|mute)\\b|تاني|وق[ّ]?ف|صوت/iu
  const all=[...document.querySelectorAll('button,[role=button],a[href="#"]')].flatMap(e=>{
    const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y)
    if(e.disabled||!r.width||!top||!e.contains(top))return []
    const name=(e.getAttribute('aria-label')||e.innerText||e.id).replace(/\\s+/g,' ').trim().slice(0,40)
    return [{x,y,name,size:r.width*r.height*(more.test(name)?0:says.test(name)?100:1)}]
  }).filter(e=>e.size).sort((a,b)=>b.size-a.size)
  return all[0]?{...all[0],sure:all[0].size>0&&says.test(all[0].name)}:null
})()`
const codes={ArrowUp:38,ArrowLeft:37,ArrowRight:39,Enter:13}

// site: an open closed browser. `keep(tab,slot,about)` takes a picture, `fault` tells what went wrong while playing and `hint` a doubt.
// Returns whether the play itself was photographed.
export async function play({site,page,view,keep,fault,hint}){
  let playing=false,kept=false
  const said=new Set(),tab=await site.tab(view,text=>{if(playing&&!said.has(text)&&said.size<3){said.add(text);fault('playing for some seconds: '+text)}})
  const key=(type,name)=>tab.ask('Input.dispatchKeyEvent',{type,key:name,code:name,windowsVirtualKeyCode:codes[name]})
  const pixels=async()=>(await tab.ask('Page.captureScreenshot',{format:'jpeg',quality:40})).data
  async function press({x,y}){
    if(view.mobile){await tab.ask('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await tab.ask('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
    else for(const type of ['mousePressed','mouseReleased'])await tab.ask('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})
  }
  try{
    if(!await tab.open(page))return false
    await delay(1500)
    playing=true
    // A game may first ask for a car and a street, and its road may appear only after that.
    let first=await tab.value(opener),name=''
    const place=e=>[e.name,Math.round(e.x),Math.round(e.y)].join()
    if(first)for(let i=0;first&&i<3;i++){
      await press(first)
      name=first.name||'its largest button'
      await delay(700)
      const next=await tab.value(opener)
      if(!next?.sure||place(next)===place(first))break
      first=next
    }else{await key('keyDown','Enter');await key('keyUp','Enter')}
    const start=name?'pressing "'+name+'"':'pressing the Enter key',seen=[]
    await delay(1300)
    if(!await tab.value(stage))return false
    await keep(tab,'p1','the game, 2 seconds after '+start);kept=true;seen.push(await pixels())
    // A phone has no arrow keys, so there the game goes on without a player.
    if(!view.mobile)await key('keyDown','ArrowUp')
    for(const [slot,moves,about] of [['p2',['ArrowRight','ArrowLeft'],'about 5 seconds'],['p3',['ArrowLeft','ArrowRight','ArrowRight','ArrowLeft'],'about 10 seconds']]){
      for(const move of moves){
        if(!view.mobile){await key('keyDown',move);await delay(280);await key('keyUp',move)}
        await delay(view.mobile?1200:900)
      }
      await keep(tab,slot,'the game after '+about+(view.mobile?' without any touch':' with the Up arrow held and short turns to both sides'));seen.push(await pixels())
    }
    if(!view.mobile)await key('keyUp','ArrowUp')
    // Without a touch, a phone game may rightly stand still.
    if(!view.mobile&&new Set(seen).size===1)hint('the picture of the game never changes after '+start+' and holding the arrow keys')
    return kept
  }catch(error){
    if(error.message!=='frozen')throw error
    if(playing)fault('playing for some seconds freezes the page')
    return kept
  }finally{await tab.close().catch(()=>{})}
}
