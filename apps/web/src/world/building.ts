import * as THREE from 'three'
import {Kit,pixels} from './kit'
import {desks,ownerDesk,size,tables} from './plan.mjs'

export type Counts={todo:number;doing:number;waiting:number;done:number}
const wood={top:'#f3b174',edge:'#c97a4b',leg:'#6b3f45'},ink='#2a3346',cream='#fbe9c9'
const {width:W,depth:D}=size

function floor(){
  const s=16
  return pixels(W*s,D*s,box=>{
    const area=(c:string,x:number,z:number,w:number,d:number)=>box(c,x*s,z*s,w*s,d*s)
    area('#e6ac73',0,0,W,D)
    for(let r=0;r<D*2;r++)for(let c=-1;c<W/2;c++){
      const x=c*2+(r%2?1:0),tone=['#e9b27b','#e3a66c','#ecb983','#dfa067'][(r*7+c*5+99)%4]!
      box(tone,x*s,r*8,s*2-1,7)
    }
    // Private rooms get carpet, the kitchen gets tiles and each team gets a rug.
    const carpet=(a:string,b:string,x:number,z:number,w:number,d:number)=>{
      area(a,x,z,w,d)
      for(let i=0;i<w*4;i++)for(let j=0;j<d*4;j++)if((i+j)%2)box(b,(x+i/4)*s,(z+j/4)*s,4,4)
    }
    carpet('#2f7f76','#2b766e',0,0,7.5,5.7)
    carpet('#5b7fa6','#55789e',7.5,0,7.5,5.7);carpet('#7a6cab','#7265a2',15,0,7.5,5.7)
    carpet('#56616f','#505b69',22.5,0,5.5,5.7)
    for(let i=0;i<8;i++)for(let j=0;j<7;j++)area((i+j)%2?'#f6ead2':'#d8e6dc',7+i*.75,12.9+j*.75,.75,.75)
    const rug=(a:string,b:string,x:number,z:number,w:number,d:number)=>{area(b,x,z,w,d);area(a,x+.14,z+.14,w-.28,d-.28);area(b,x+.3,z+.3,w-.6,.08);area(b,x+.3,z+d-.38,w-.6,.08)}
    rug('#d98f8a','#b9656b',1,7,5.9,6);rug('#8fc3b1','#5d9c8b',8.6,7,8.4,6);rug('#9db4d8','#6f8bb8',19,7,5.9,6)
    rug('#e7b65c','#c98d3b',.9,14.4,5.1,3.1)
    area('#2c4a52',25.6,13.6,2,2);area('#65eed1',25.8,13.8,1.6,.12);area('#65eed1',25.8,15.28,1.6,.12)
  })
}

function skyline(night:boolean){
  return pixels(96,48,box=>{
    box(night?'#1b2350':'#8fd6ee',0,0,96,48);box(night?'#2b3270':'#b9e8f2',0,24,96,24)
    if(night){for(let i=0;i<26;i++)box('#fdf3c4',(i*37)%96,(i*19)%26,1,1);box('#fff3cf',74,6,7,7);box('#1b2350',72,5,5,5)}
    else{box('#fffdf0',12,9,18,4);box('#fffdf0',16,6,9,3);box('#fffdf0',62,14,22,4);box('#fffdf0',68,11,10,3)}
    for(const [x,h,w] of [[0,18,12],[13,27,9],[24,14,14],[39,30,10],[50,20,13],[64,25,8],[74,16,12],[87,23,9]] as const){
      box(night?'#262b58':'#5d93ae',x,48-h,w,h)
      for(let a=2;a<w-2;a+=3)for(let b=3;b<h-2;b+=4)if(!night||(a*b+x)%3)box(night?'#ffcf70':'#a9d6e2',x+a,48-h+b,1,2)
    }
  })
}

function plant(k:Kit,x:number,z:number,scale=1,y=0){
  const b=(dx:number,dy:number,dz:number,w:number,h:number,d:number,c:string)=>k.box(x+dx*scale,y+dy*scale,z+dz*scale,w*scale,h*scale,d*scale,c)
  b(0,0,0,.5,.45,.5,'#e58f5b');b(0,.38,0,.58,.12,.58,'#c46f43');b(0,.5,0,.12,.5,.12,'#4c6b46')
  b(0,.8,0,.62,.5,.62,'#4f8a5b');b(.2,1.15,.1,.42,.42,.42,'#6fae6a');b(-.24,1,-.12,.38,.4,.38,'#3f7650');b(.02,1.5,-.06,.26,.24,.26,'#8cc47c')
}

function desk(k:Kit,x:number,z:number,i:number){
  const f=z+.95
  k.box(x,.62,f,1.9,.1,.86,wood.top).box(x,.56,f+.36,1.9,.08,.12,wood.edge)
  for(const a of [-.85,.85])k.box(x+a,0,f-.32,.1,.58,.1,wood.leg).box(x+a,0,f+.32,.1,.58,.1,wood.leg)
  k.box(x,.2,f+.36,1.62,.3,.05,'#dd9259')
  // Laptop. The lid faces the visitor, like the portraits.
  k.box(x,.72,f-.1,.62,.03,.42,'#8d99ad').box(x,.74,f+.13,.64,.42,.05,'#46536b')
  // Chair.
  k.box(x,.42,z-.02,.62,.1,.56,'#59607d').box(x,.5,z-.32,.62,.72,.1,'#6b7394').box(x,.1,z,.1,.34,.1,ink).box(x,.05,z,.56,.07,.12,ink).box(x,.05,z,.12,.07,.56,ink)
  if(i%2)plant(k,x-.72,f,.3,.72);else k.box(x-.7,.72,f,.17,.17,.17,'#fff5dc').box(x-.58,.76,f,.06,.09,.05,'#fff5dc')
  if(i%3===0)k.box(x+.68,.72,f,.34,.07,.28,'#d4544e').box(x+.7,.79,f+.01,.3,.06,.25,'#fff3d6').box(x+.67,.85,f,.32,.06,.26,'#2f7f86')
  else k.box(x+.72,.72,f+.1,.08,.36,.08,ink).box(x+.6,1.04,f+.1,.34,.12,.18,'#f2b84b')
}

export function building(){
  const group=new THREE.Group(),k=new Kit()
  const skin=new THREE.MeshLambertMaterial({map:floor()})
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(W,D).rotateX(-Math.PI/2).translate(W/2,.002,D/2),skin)
  ground.receiveShadow=true
  // Base, like a model on a stand.
  k.box(W/2,-.5,D/2,W+.5,.49,D+.5,'#8a5348').box(W/2,-.95,D/2,W+.9,.46,D+.9,'#4b2f3c')

  // Back walls with real openings for the windows.
  const panes:[number,number,number][]=[[1.9,2.4,0],[5.4,2.4,0],[9.4,2.6,0],[16.9,2.6,0],[24.9,3.2,0]]
  const H=3.1,sill=1.15,head=2.65
  k.box(W/2,0,-.12,W+.48,sill,.24,cream).box(W/2,head,-.12,W+.48,H-head,.24,cream).box(W/2,0,.02,W,.22,.06,'#b86b4d').box(W/2,H,-.12,W+.56,.12,.34,'#8a5348')
  let from=-.24
  for(const [x,w] of [...panes,[W+.24,0,0]] as const){
    const to=x-w/2
    k.box((from+to)/2,sill,-.12,to-from,head-sill,.24,cream)
    from=x+w/2
  }
  for(const [x,w] of panes){
    k.box(x,sill-.06,.02,w+.2,.1,.36,'#fff9ea').box(x,head-.04,-.06,w+.16,.1,.2,'#fff9ea').box(x,sill,-.1,.08,head-sill,.1,'#fff9ea').box(x,(sill+head)/2,-.1,w,.07,.1,'#fff9ea')
    for(const a of [-1,1])k.box(x+a*w/2,sill,-.06,.1,head-sill,.2,'#fff9ea')
  }
  const wz=[7,16.2]
  k.box(-.12,0,(D-.24)/2+.12,.24,H,wz[1]!-1.3+.24,cream).box(-.12,0,D-.4,.24,H,.8,cream)
  k.box(-.12,0,wz[1]!,.24,sill,3,cream).box(-.12,head,wz[1]!,.24,H-head,3,cream).box(.02,0,D/2,.06,.22,D,'#b86b4d').box(-.12,H,D/2,.34,.12,D+.3,'#8a5348')
  k.box(.02,sill-.06,wz[1]!,.36,.1,2.7,'#fff9ea').box(-.1,sill,wz[1]!,.1,head-sill,.08,'#fff9ea').box(-.1,(sill+head)/2,wz[1]!,.1,.07,2.6,'#fff9ea')

  // Owner office: large desk, shelf, armchair corner.
  const o=ownerDesk
  k.box(o.x,.66,o.z+1.05,2.8,.12,1.05,'#7a4636').box(o.x,0,o.z+1.4,2.5,.66,.12,'#93573f')
  for(const a of [-1.2,1.2])k.box(o.x+a,0,o.z+1.05,.34,.66,.9,'#6a3b30')
  k.box(o.x,.78,o.z+.92,.7,.03,.45,'#d9dee6').box(o.x,.8,o.z+1.16,.72,.46,.05,'#eef2f6')
  k.box(o.x,.42,o.z-.02,.78,.12,.66,'#2b3850').box(o.x,.5,o.z-.4,.82,1.05,.14,'#34435f').box(o.x,.1,o.z,.12,.34,.12,ink).box(o.x,.04,o.z,.7,.08,.7,ink)
  k.box(o.x+1.12,.78,o.z+1.1,.12,.34,.12,'#c9973a').box(o.x+1.12,1.1,o.z+1.1,.36,.2,.28,'#1f7a6d')
  k.box(.5,0,1.7,.8,2.3,3,'#7a4636')
  for(let s=0;s<4;s++){
    k.box(.56,.2+s*.52,1.7,.76,.42,2.8,'#54303a')
    for(let b=0;b<11;b++)if((b*3+s)%7)k.box(.8,.2+s*.52,.48+b*.24,.42,.26+((b+s)%3)*.05,.17,['#d8574c','#f0b24a','#2f8f86','#5d74b8','#efe2c4','#8a5aa0'][(b*5+s*2)%6]!)
  }
  plant(k,6.7,.9,1.15)

  // Meeting rooms.
  tables.forEach(({x,z},i)=>{
    k.box(x,.64,z,3.8,.1,1.5,i?'#e9d3ac':'#f3b174').box(x,.58,z,3.5,.08,1.2,wood.edge).box(x-1.2,0,z,.2,.6,.8,wood.leg).box(x+1.2,0,z,.2,.6,.8,wood.leg)
    for(const [a,b,c] of [[-1.3,-1.25,0],[0,-1.25,0],[1.3,-1.25,0],[-.7,1.25,2],[.7,1.25,2],[-2.45,0,1],[2.45,0,3]] as const){
      const back=[[0,-.3],[-.3,0],[0,.3],[.3,0]][c]!
      k.box(x+a,.42,z+b,.56,.09,.56,'#d9705d').box(x+a+back[0]!,.5,z+b+back[1]!,c%2?.09:.56,.62,c%2?.56:.09,'#c35a4b').box(x+a,0,z+b,.09,.42,.09,ink).box(x+a,.02,z+b,.46,.05,.46,ink)
    }
    k.box(x-.9,.74,z-.3,.34,.02,.26,'#fffaf0',.2).box(x+.8,.74,z+.25,.34,.02,.26,'#fffaf0',-.3).box(x+.1,.74,z,.18,.2,.18,'#65b9a8')
    k.box(x+2,1,.1,2.2,1.35,.1,ink)
    plant(k,x+3.1,5,.85)
  })

  // Server room.
  for(const x of [23.9,25.3,26.7])k.box(x,0,1.2,1.1,2.35,1.1,'#222b3d').box(x,.12,1.77,.96,2.1,.05,'#121826').box(x,2.35,1.2,1.16,.08,1.16,'#3a475f')
  k.box(25.3,2.45,1,3.8,.1,.16,'#65eed1')

  Object.values(desks).forEach(({x,z},i)=>desk(k,x,z,i))

  // Lounge, coffee bar, table tennis and the entrance.
  k.box(3,.2,15.1,3.4,.3,1,'#e2675a').box(3,.2,14.62,3.4,.85,.24,'#cf5549').box(1.36,.2,15.1,.26,.6,1,'#cf5549').box(4.64,.2,15.1,.26,.6,1,'#cf5549')
  k.box(2.2,.5,14.8,.5,.36,.16,'#ffd98a').box(4,.5,14.8,.5,.36,.16,'#7fd1c0')
  k.box(3,.34,16.9,2.1,.09,.9,wood.top).box(2.2,0,16.9,.12,.36,.6,wood.leg).box(3.8,0,16.9,.12,.36,.6,wood.leg).box(2.7,.43,16.8,.4,.05,.3,'#5d74b8').box(3.5,.43,17,.16,.14,.16,'#fff5dc')
  plant(k,.8,13.7,1);plant(k,5.7,17.3,.8)
  k.box(10.3,0,13.7,3.4,.86,.8,'#2f7f76').box(10.3,.86,13.7,3.6,.1,.94,'#f6e3bd').box(9.4,.96,13.6,.74,.66,.5,'#d9dee6').box(9.4,1.1,13.87,.5,.26,.05,ink).box(9.4,1.62,13.6,.5,.1,.36,'#a53d38')
  for(const a of [10.4,10.66,10.92])k.box(a,.96,13.5,.17,.18,.17,'#fff5dc')
  k.box(11.5,.96,13.6,.44,.16,.36,'#d9945a').box(11.42,1.12,13.62,.17,.15,.17,'#d8493f').box(11.62,1.12,13.55,.16,.15,.16,'#8cc47c')
  k.box(17.5,.68,15.7,3.2,.08,1.6,'#2a7fae').box(17.5,.765,15.7,3.2,.005,.05,'#ffffff').box(17.5,.76,15.7,.05,.24,1.7,'#f4f7fa').box(17.5,.62,15.7,3.26,.07,1.66,'#f4f7fa')
  for(const a of [-1.3,1.3])for(const b of [-.6,.6])k.box(17.5+a,0,15.7+b,.1,.62,.1,ink)
  k.box(27.8,0,13.6,.3,2.5,.2,'#16857a').box(27.8,0,15.6,.3,2.5,.2,'#16857a').box(27.8,2.5,14.6,.34,.26,2.3,'#0f5f58').box(27.62,2.56,14.6,.03,.14,1.5,'#65eed1')
  plant(k,27.2,12.7,1.05);plant(k,27.2,16.7,1.05);plant(k,18,7.4,.95);plant(k,7.7,7.3,.95);plant(k,26.6,7.2,1.1)
  const mesh=k.mesh()

  // Glass fronts: a frame and a light pane, so nobody disappears behind a wall.
  const frame=new Kit(),glass=new Kit(),T=2.15
  const wall=(x:number,z:number,w:number,d:number)=>{
    glass.box(x,.1,z,Math.max(w,.04),T-.1,Math.max(d,.04),'#bfeee6')
    frame.box(x,0,z,w||.12,.12,d||.12,'#31565b').box(x,T,z,(w||.12)+.02,.09,(d||.12)+.02,'#31565b')
    const long=w||d,n=Math.max(1,Math.round(long/1.7))
    for(let i=0;i<=n;i++)frame.box(w?x-w/2+w*i/n:x,0,d?z-d/2+d*i/n:z,.08,T,.08,'#31565b')
  }
  for(const x of [7.5,15,22.5])wall(x,2.85,0,5.7)
  for(const [a,b] of [[0,5.1],[6.5,12.7],[14.1,20.1],[21.5,25.6],[27,28]] as const)wall((a+b)/2,5.7,b-a,0)
  const clear=new THREE.MeshLambertMaterial({color:'#c6f5ec',transparent:true,opacity:.17,depthWrite:false})
  const sheet=glass.mesh(clear)
  sheet.castShadow=sheet.receiveShadow=false
  sheet.renderOrder=2

  // Skyline behind every opening.
  const day=skyline(false),night=skyline(true)
  const view=new THREE.MeshBasicMaterial({map:day})
  for(const [x,w] of panes){
    const p=new THREE.Mesh(new THREE.PlaneGeometry(w,head-sill),view)
    p.position.set(x,(sill+head)/2,-.2);group.add(p)
  }
  const side=new THREE.Mesh(new THREE.PlaneGeometry(2.7,head-sill),view)
  side.position.set(-.2,(sill+head)/2,wz[1]!);side.rotation.y=Math.PI/2;group.add(side)

  // Meeting screens light up only while people meet.
  const screens=tables.map(({x})=>{
    const m=new THREE.Mesh(new THREE.PlaneGeometry(2,1.16),new THREE.MeshBasicMaterial({map:pixels(40,23,box=>{
      box('#0f3a42',0,0,40,23);box('#65eed1',3,3,14,2);box('#9fd8d0',3,7,10,1);box('#9fd8d0',3,10,12,1);box('#9fd8d0',3,13,8,1)
      ;[6,9,7,12,15].forEach((h,i)=>box(i===4?'#ffd578':'#3fae9d',21+i*3.4,19-h,2,h));box('#e9fffa',20,19,18,1)
    })}))
    m.position.set(x+2,1.68,.17);group.add(m)
    return m
  })

  // Task wall: one note per task, drawn from the board.
  const canvas=document.createElement('canvas')
  canvas.width=768;canvas.height=288
  const notes=new THREE.CanvasTexture(canvas)
  notes.colorSpace=THREE.SRGBColorSpace
  notes.anisotropy=8
  const board=new THREE.Mesh(new THREE.PlaneGeometry(5.6,2.1),new THREE.MeshBasicMaterial({map:notes}))
  board.position.set(.06,1.85,9.8);board.rotation.y=Math.PI/2
  const rim=new Kit().box(.02,.74,9.8,.06,2.24,5.8,'#6b3f45').mesh()
  function tasks(counts:Counts,labels:string[],dark:boolean){
    const ctx=canvas.getContext('2d')!
    ctx.fillStyle=dark?'#123039':'#fdf6e3';ctx.fillRect(0,0,768,288)
    const keys=['todo','doing','waiting','done'] as const
    const tint={todo:'#9db4c4',doing:'#5b9cf6',waiting:'#f3a54a',done:'#3fb295'}
    keys.forEach((key,i)=>{
      const x=12+i*188
      ctx.fillStyle=dark?'#1b4048':'#f0e4c6';ctx.fillRect(x,12,176,264)
      ctx.fillStyle=tint[key];ctx.fillRect(x,12,176,8)
      ctx.fillStyle=dark?'#eafff9':'#2b3a42';ctx.textAlign='center';ctx.font='700 30px "Alexandria Variable",sans-serif'
      ctx.fillText(labels[i]!,x+88,58,164)
      const n=Math.min(counts[key],12)
      for(let j=0;j<n;j++){
        const a=x+14+(j%3)*52,b=78+Math.floor(j/3)*48
        ctx.fillStyle='#0002';ctx.fillRect(a+3,b+3,44,38);ctx.fillStyle=tint[key];ctx.fillRect(a,b,44,38)
        ctx.fillStyle='#fff9';ctx.fillRect(a+6,b+9,30,4);ctx.fillRect(a+6,b+18,22,4)
      }
      if(counts[key]>12){ctx.fillStyle=dark?'#eafff9':'#2b3a42';ctx.font='600 20px "Alexandria Variable",sans-serif';ctx.fillText('+'+(counts[key]-12),x+88,272)}
    })
    notes.needsUpdate=true
  }

  // Folders on the owner's desk: one for each task that waits.
  const pile=Array.from({length:8},(_,i)=>{
    const m=new Kit().box(0,0,0,.42,.05,.32,['#f2b84b','#e2675a','#5d9fd6'][i%3]!,(i*37%7-3)*.05).box(0,.05,0,.38,.02,.28,'#fffaf0').mesh()
    m.position.set(o.x-.95,.78+i*.075,o.z+1.05);group.add(m)
    return m
  })

  const lights=new THREE.InstancedMesh(new THREE.BoxGeometry(.09,.045,.02),new THREE.MeshBasicMaterial(),3*2*13)
  const spot=new THREE.Matrix4()
  for(let i=0;i<lights.count;i++)lights.setMatrixAt(i,spot.makeTranslation([23.9,25.3,26.7][Math.floor(i/26)]!-.3+(i%2)*.16,.3+Math.floor((i%26)/2)*.15,1.81))
  group.add(ground,mesh,frame.mesh(),sheet,rim,board,lights)

  const tone=new THREE.Color()
  return {group,screens,pile,tasks,
    sky(dark:boolean){view.map=dark?night:day;view.needsUpdate=true},
    // Green: a provider is enabled. Blue: a run is active. Dim: no provider.
    servers(t:number,linked:boolean,running:boolean){
      for(let i=0;i<lights.count;i++){
        const on=running?Math.sin(t*9+i*2.3)>-.2:Math.sin(t*1.3+i*1.7)>-.55
        lights.setColorAt(i,tone.set(!linked?(i%13?'#33405a':'#c98a3b'):on?(running&&i%3?'#5bc0ff':'#5ff0bf'):'#24504d'))
      }
      if(lights.instanceColor)lights.instanceColor.needsUpdate=true
    },
    end(){day.dispose();night.dispose()}}
}
