import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {path} from '../scripts/common.mjs'
import {openSite,screens} from '../apps/api/src/browser.mjs'
import {findBrowser,photograph} from '../apps/api/src/camera.mjs'
import {mayPlay,play} from '../apps/api/src/player.mjs'

const page=content=>[{path:'index.html',content}]
const exactly=(list,patterns)=>{assert.equal(list.length,patterns.length,JSON.stringify(list));patterns.forEach((p,i)=>assert.match(list[i],p))}

test('only a page that draws, listens to the arrow keys and speaks of a game is played',()=>{
  const split=[{path:'index.html',content:'<canvas id="c"></canvas>'},{path:'js/a.js',content:'if(e.key==="ArrowUp")gas()'},{path:'js/b.js',content:'let bestScore=0'}]
  assert.equal(mayPlay(split),true)
  for(let i=0;i<3;i++)assert.equal(mayPlay(split.filter((_,n)=>n!==i)),false)
  assert.equal(mayPlay([{path:'README.md',content:'<canvas> ArrowUp game'}]),false)
})

test('plays a game and keeps pictures of the play, not only of its menu',{skip:!findBrowser(),timeout:120000},async t=>{
  const shoot=async(files,use=true)=>{
    const out=mkdtempSync(path('visitor-game-'))
    t.after(()=>rmSync(out,{recursive:true,force:true}))
    return photograph({files,pages:['index.html'],out,use})
  }
  const played=seen=>seen.pictures.filter(p=>/-p\d/.test(p.name)).map(p=>p.name.slice(2,-4))
  // Two steps with one name before the play, and a road that appears only then. The error comes while somebody steers.
  const game=(listens,after='')=>page(`<!doctype html><html lang="en"><title>x</title><meta name="viewport" content="width=device-width"><style>canvas{position:fixed;inset:0;width:100%;height:100%}main{position:relative}</style><canvas id="road" hidden></canvas>
    <main><button id="sound" style="width:300px;height:200px">Mute</button><button id="go">Next</button><p><button id="car" hidden>Next</button></p><b id="score">0</b></main>
    <script>let on=false,x=0;const g=road.getContext('2d');go.onclick=()=>{go.hidden=true;car.hidden=false};car.onclick=()=>{car.hidden=true;road.hidden=false;on=true;score.textContent='1';${after}};sound.onclick=()=>sound.textContent=sound.textContent==='Mute'?'Sound':'Mute'
    ${listens}
    const frame=t=>{g.fillStyle='#0a0';g.fillRect(0,0,300,150);g.fillStyle='#fff';g.fillRect(on?t/20%300:0,60+x,40,20);requestAnimationFrame(frame)};requestAnimationFrame(frame)</script>`)
  const steers="onkeydown=e=>{if(e.key==='ArrowRight'&&on){x+=5;if(x===10)setTimeout(()=>{throw Error('crash')})}}"
  const [seen,calm,quiet,still]=await Promise.all([shoot(game(steers)),shoot(game('')),shoot(game(steers),false),
    shoot(page(`<!doctype html><title>game</title><style>canvas{width:100%;height:80vh}</style><canvas></canvas><script>onkeydown=e=>e.key==='ArrowUp'</script>`))])
  assert.deepEqual(played(seen),['desktop-p1','desktop-p2','desktop-p3','phone-p1','phone-p2','phone-p3'])
  assert.equal(seen.pictures.find(p=>p.name==='1-phone-p1.jpg').about,'the game, 2 seconds after pressing "Next"')
  assert.deepEqual(seen.tried.game,['desktop','phone'])
  exactly(seen.faults,[/^index\.html \(desktop\): playing for some seconds: script error: Error: crash/])
  // A page with a large drawing that no key moves is no game, and the camera alone never plays.
  for(const s of [calm,quiet])assert.deepEqual([s.tried?.game,played(s)],[undefined,[]])
  // A game that does not start tells its maker. On a phone it may wait for a finger.
  assert.deepEqual(still.polish.filter(p=>/never changes/.test(p)),['index.html (desktop): the picture of the game never changes after pressing the Enter key and holding the arrow keys'])
})

test('a game that stops at its start is not called played',{skip:!findBrowser(),timeout:60000},async()=>{
  const files=page(`<!doctype html><title>game</title><canvas style="width:100%;height:80vh"></canvas><button id="go" onclick="for(;;);">Start</button>`),site=await openSite({files})
  const faults=[],kept=[]
  try{
    assert.equal(await play({site,page:'index.html',view:screens.desktop,keep:async(tab,slot)=>kept.push(slot),fault:text=>faults.push(text),hint:()=>{}}),false)
    assert.deepEqual([faults,kept],[['playing for some seconds freezes the page'],[]])
  }finally{await site.close()}
})
