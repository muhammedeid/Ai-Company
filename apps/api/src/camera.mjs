import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {findBrowser,openSite,screens} from './browser.mjs'
import {tryPages} from './visitor.mjs'
import {mayPlay,play} from './player.mjs'
import {needsBuild,runChecks} from './checks.mjs'

// Takes pictures of delivered pages, so that the author and the reviewers judge what a visitor sees.
const views=[{...screens.desktop,most:7},{...screens.phone,most:5}]
export {findBrowser}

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

// files: [{path,content}] served to the page. Pictures go to the folder `out`.
// `use` also lets a visitor try every control, in windows of its own beside the camera. What that finds comes back
// as `faults`, with `tried` to say how far it went. `disk` is false for pages that need a server.
// `checks` are the tester's. They run after the rest, and their results come back as `ran`.
export async function photograph({files,pages,out,browser=findBrowser(),signal,use=false,disk=true,checks=[],limit=(use?210000:100000)+(checks.length?60000:0)}){
  const site=await openSite({files,browser,signal,limit})
  const pictures=[],findings=[],polish=[],faults=[],open=pages.slice(0,3)
  const note=(list,most,page,view,text)=>{
    const line=(page+' ('+view+'): '+text).replace(/\s+/gu,' ').slice(0,280)
    if(list.length<most&&!list.includes(line))list.push(line)
  }
  const capture=async(tab,page,view,step,about,by)=>{
    const {data}=await tab.ask('Page.captureScreenshot',{format:'jpeg',quality:80}),name=(open.indexOf(page)+1)+'-'+view+'-'+step+'.jpg'
    writeFileSync(join(out,name),Buffer.from(data,'base64'))
    const old=pictures.findIndex(p=>p.name===name)
    if(old>=0)pictures.splice(old,1)
    pictures.push({name,page,view,about,...(by?{by}:{})})
  }
  async function look(){
    const stuck=new Set()
    // The first picture of a family of pages explains it. Later pages need fewer.
    for(const [at,page] of open.entries())for(const view of views){
      if(stuck.has(page))continue
      const report=text=>note(findings,24,page,view.name,text)
      const tab=await site.tab(view,report)
      const shot=(step,about)=>capture(tab,page,view.name,step,about)
      if(!await tab.open(page)&&!await tab.ask('Runtime.evaluate',{expression:'1'},3000).catch(()=>false)){
        stuck.add(page)
        report('the page freezes while it opens, so nothing of it can be seen')
        await tab.close().catch(()=>{})
        continue
      }
      // Two early moments show the opening motion. The settled page follows.
      const motion=at===0&&!view.mobile
      if(motion){
        await delay(150);await shot('0a','just after loading')
        await delay(500);await shot('0b','half a second later')
      }
      await delay(2200)
      const {height,view:tall,over,out:wide,pictures:broken,empty}=await tab.value(measure)
      if(empty)report('the page is empty')
      if(over>1)report('the page is '+over+'px wider than the screen because of '+(wide.join(', ')||'its content'))
      for(const name of broken)report('picture does not load: '+name)
      // The page may break this measurement. Its pictures matter more.
      const {missing=[],tiny=[],tight=[],pale=[],cut=[]}=await tab.value(inspect).catch(()=>undefined)??{}
      const hint=(rows,text)=>{if(rows.length)note(polish,18,page,view.name,text+rows.join(', '))}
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
          await tab.value('scrollTo({top:'+y+',behavior:"instant"})')
          await delay(900)
        }
        await shot(String(i+1),count===1?'the whole page':'scrolled '+Math.round(100*i/(count-1))+'%')
      }
      // Closing is only tidying up. It never costs the pictures that were taken.
      await tab.close().catch(()=>{})
    }
  }
  try{
    mkdirSync(out,{recursive:true})
    const [seen,used]=await Promise.allSettled([look(),use?tryPages({site,files,pages:open,disk,fault:(...row)=>note(faults,14,...row),hint:(...row)=>note(polish,18,...row),keep:capture}):undefined])
    // A page that stops the camera may still have shown its visitor why.
    if(seen.status==='rejected'&&!faults.length)throw seen.reason
    // The first page is played when it is a game. This is alone in the browser, so that the game runs at its own speed.
    const game=[]
    if(use&&mayPlay(files))for(const view of views){
      const page=open[0],row=list=>text=>note(list,list===faults?16:18,page,view.name,text)
      if(await play({site,page,view,fault:row(faults),hint:row(polish),keep:(tab,step,about)=>capture(tab,page,view.name,step,about)}).catch(()=>false))game.push(view.name)
    }
    const ran=checks.length&&!needsBuild(files)?await runChecks(site,checks).catch(()=>undefined):undefined
    return {pictures:pictures.sort((a,b)=>a.name<b.name?-1:1),findings,polish,...(use?{faults,tried:{...used.value??{cut:true},...(game.length?{game}:{})}}:{}),...(ran?{ran}:{})}
  }finally{await site.close()}
}
