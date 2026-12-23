import {
  WebGLRenderer,Scene,PerspectiveCamera,HemisphereLight,DirectionalLight,PointLight,Vector3,Vector2,Raycaster,
  InstancedMesh,BoxGeometry,MeshBasicMaterial,Matrix4,Color,PCFShadowMap,Mesh,SphereGeometry,PlaneGeometry,CanvasTexture,Group
} from 'three'
import {building,type Counts} from './building'
import {Person,type Act} from './person'
import {Kit,dispose} from './kit'
import {breaks,desks,door,ownerDesk,route,size,tables,type Moment,type Placement,type Spot} from './plan.mjs'

export type Member={id:string;index:number;picture:string}
export type Facts={counts:Counts;labels:string[];linked:boolean;running:boolean;waiting:number}
export type Anchor={x:number;y:number}
export const zones={
  owner:[3.6,2.6,3.6],board:[.3,3.3,9.8],roomA:[tables[0]!.x,2.6,3],roomB:[tables[1]!.x,2.6,3],servers:[25.3,2.9,1.6],door:[27.6,3,14.6]
} satisfies Record<string,[number,number,number]>
export type Zone=keyof typeof zones
const shots:Record<string,{x:number;z:number;reach:number}>={
  owner:{x:3.8,z:3,reach:5},meetings:{x:15,z:3,reach:8.4},team:{x:13,z:10,reach:12},lounge:{x:9,z:15.4,reach:9.5},servers:{x:25,z:3,reach:5}
}
const acts:Record<Placement['mode'],Act>={live:'type',work:'read',review:'review',meeting:'listen',owner:'wait',free:'rest',off:'away'}
const OWNER='owner'
// Staff keep their places when the owner leaves the page and comes back.
const memory=new Map<string,Spot>()
let arrived=false

export class Stage {
  private renderer:WebGLRenderer
  private scene=new Scene()
  private camera=new PerspectiveCamera(24,2,1,220)
  private office=building()
  private people=new Map<string,Person>()
  private placements:Record<string,Placement>={}
  private strolls=new Map<string,{spot:Spot;until:number}>()
  private nextStroll=5
  private hemi=new HemisphereLight();private sun=new DirectionalLight();private lamps:PointLight[]=[]
  private sparks:InstancedMesh;private confetti:InstancedMesh;private burst:{p:Vector3;v:Vector3;spin:number}[]=[];private burstAge=9
  private ring:Mesh;private ball:Mesh;private cat=new Group();private tail!:Mesh
  private facts:Facts|undefined
  private view={az:.37,pol:1.01,dist:60,x:size.width/2,y:0,z:size.depth/2}
  private goal={...this.view}
  private shot='';private tall=false;private near=1
  private slow=0;private frames=0;private lean=false
  private selected='';private dark=false
  private time=0;private last=0;private frame=0;private carry=0
  private dirty=true;private seen=true;private hold=0
  private observer:IntersectionObserver;private sizer:ResizeObserver
  private ray=new Raycaster()
  still=false
  // Set when the owner chose motion explicitly. Then a slow device keeps it.
  insist=false
  onSlow?:()=>void
  onFrame?:()=>void
  onPick?:(id:string)=>void
  onHover?:(id:string)=>void

  constructor(private canvas:HTMLCanvasElement,still:boolean){
    this.still=still
    this.renderer=new WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=PCFShadowMap
    const {sun}=this
    sun.position.set(-3,26,26);sun.target.position.set(13,0,8)
    sun.castShadow=true
    sun.shadow.mapSize.set(2048,2048)
    Object.assign(sun.shadow.camera,{left:-20,right:20,top:16,bottom:-16,near:5,far:70})
    sun.shadow.bias=-.0006;sun.shadow.normalBias=.035;sun.shadow.radius=3
    for(const [x,y,z,power] of [[3.5,2.6,3,16],[11.3,2.6,3,16],[18.7,2.6,3,16],[25.2,2.2,3.4,9],[4,3,10,18],[12.8,3,10,24],[22,3,10,18],[4,2.6,15.6,14],[12,2.8,15.3,16]] as const){
      const lamp=new PointLight('#ffc37a',power,11,1.5)
      lamp.position.set(x,y,z);lamp.visible=false
      this.lamps.push(lamp)
    }
    this.sparks=new InstancedMesh(new BoxGeometry(.075,.075,.075),new MeshBasicMaterial({color:'#7df5da',transparent:true,opacity:.95}),42)
    this.confetti=new InstancedMesh(new BoxGeometry(.13,.02,.09),new MeshBasicMaterial(),90)
    const tint=new Color()
    for(let i=0;i<90;i++)this.confetti.setColorAt(i,tint.set(['#ffd578','#65eed1','#ef6f6c','#6aa8ff','#c08bf0'][i%5]!))
    this.sparks.frustumCulled=this.confetti.frustumCulled=false
    this.sparks.visible=this.confetti.visible=false
    this.ring=new Mesh(new PlaneGeometry(1.7,1.7).rotateX(-Math.PI/2),new MeshBasicMaterial({map:halo(),transparent:true,depthWrite:false,color:'#18c9a5'}))
    this.ring.visible=false
    this.ball=new Mesh(new SphereGeometry(.07,8,6),new MeshBasicMaterial({color:'#fffdf2'}))
    this.ball.visible=false
    this.addCat()
    this.scene.add(this.office.group,this.hemi,sun,sun.target,...this.lamps,this.sparks,this.confetti,this.ring,this.ball,this.cat)
    const boss=new Person(OWNER,0,ownerDesk,{owner:true})
    this.people.set(OWNER,boss);this.scene.add(boss.root)
    this.sizer=new ResizeObserver(()=>this.resize());this.sizer.observe(canvas.parentElement!)
    this.observer=new IntersectionObserver(rows=>{this.seen=rows.at(-1)!.isIntersecting;this.wake()});this.observer.observe(canvas)
    document.addEventListener('visibilitychange',this.wake)
    this.controls()
    this.theme(false)
    this.resize()
    Object.assign(this.view,this.goal)
    if(!still){this.view.dist*=1.35;this.view.az+=.5}
    this.wake()
  }

  // People and facts
  staff(list:Member[]){
    for(const {id,index,picture} of list){
      if(this.people.has(id)||!desks[id])continue
      const p=new Person(id,index,memory.get(id)??desks[id]!,{picture})
      this.people.set(id,p);this.scene.add(p.root)
      if(!arrived&&!this.still){p.root.position.set(door.x-.4,0,door.z);p.delay=.35+index*.16;p.hurry=2.4}
    }
    if(this.still)arrived=true
  }
  update(placements:Record<string,Placement>,facts:Facts){
    this.placements=placements;this.facts=facts
    this.office.tasks(facts.counts,facts.labels,this.dark)
    this.office.pile.forEach((m,i)=>{m.visible=i<facts.waiting})
    this.office.screens.forEach((m,i)=>{m.visible=Object.values(placements).some(p=>p.mode==='meeting'&&p.table===i)})
    this.office.servers(0,facts.linked,facts.running)
    const starting=!arrived
    for(const [id,p] of this.people){
      const place=placements[id]
      if(!place)continue
      p.act=acts[place.mode]
      p.root.visible=place.mode!=='off'
      if(place.mode!=='free')this.strolls.delete(id)
      this.send(p,this.strolls.get(id)?.spot??place.spot,starting)
    }
    if(Object.keys(placements).length)arrived=true
    const boss=this.people.get(OWNER)!
    boss.act=facts.waiting?'read':'rest'
    this.touch()
  }
  private send(p:Person,spot:Spot,force=false){
    memory.set(p.id,spot)
    if(p.at(spot)&&!force)return
    if(this.still)p.place(spot)
    else p.walk(route(p.root.position,spot),spot)
  }
  celebrate(list:Moment[]){
    if(this.still)return
    for(const {kind,owner} of list){
      const p=this.people.get(owner)
      if(kind!=='accepted'||!p)continue
      p.cheer()
      this.burstAge=0
      this.burst=Array.from({length:90},()=>({p:p.root.position.clone().setY(2.2),v:new Vector3((Math.random()-.5)*5,3+Math.random()*4,(Math.random()-.5)*5),spin:Math.random()*9}))
      this.confetti.visible=true
    }
  }
  theme(dark:boolean){
    this.dark=dark
    this.hemi.color.set(dark?'#7f95e0':'#fff6e6');this.hemi.groundColor.set(dark?'#3b3a66':'#dca97c');this.hemi.intensity=dark?.75:1.75
    this.sun.color.set(dark?'#a9b9ff':'#fff0cf');this.sun.intensity=dark?.65:2.15
    for(const lamp of this.lamps)lamp.visible=dark
    this.office.sky(dark)
    if(this.facts)this.office.tasks(this.facts.counts,this.facts.labels,dark)
    this.touch()
  }

  // Camera
  private resize(){
    const {clientWidth:w,clientHeight:h}=this.canvas.parentElement!
    if(!w||!h)return
    this.renderer.setPixelRatio(this.lean?1:Math.min(devicePixelRatio||1,2))
    this.renderer.setSize(w,h,false)
    // A tall frame looks along the diagonal, a wide one along the long wall.
    const tall=w/h<1.3
    if(tall!==this.tall){this.tall=tall;Object.assign(this.goal,tall?{az:.8,pol:.8}:{az:.37,pol:1.01})}
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    this.aim()
    this.touch()
  }
  private aim(){
    const p=this.selected&&this.people.get(this.selected),shot=shots[this.shot]
    const wide=this.camera.aspect>1.2
    if(p){
      const goal=this.strolls.get(this.selected)?.spot??this.placements[this.selected]?.spot??p.root.position
      Object.assign(this.goal,{x:goal.x,y:wide?.9:-2.6,z:goal.z,dist:wide?17:25})
    }else if(shot)Object.assign(this.goal,{x:shot.x,y:.7,z:shot.z,dist:shot.reach*(wide?2.7:4.1)})
    else this.fit()
    this.goal.dist*=this.near
  }
  // Move back until the whole model is inside the frame, from any angle.
  private fit(){
    const g=this.goal,cam=this.camera.clone(),v=new Vector3(),right=new Vector3(),up=new Vector3()
    Object.assign(g,{x:size.width/2,y:0,z:size.depth/2,dist:60})
    for(let n=0;n<8;n++){
      put(cam,g)
      let a=9,b=-9,c=9,d=-9
      for(const x of [-.5,size.width+.5])for(const y of [-1,3.4])for(const z of [-.5,size.depth+.5]){
        v.set(x,y,z).project(cam)
        a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.y);d=Math.max(d,v.y)
      }
      const half=Math.tan(cam.fov*Math.PI/360)*g.dist
      cam.matrixWorld.extractBasis(right,up,v)
      const sx=(a+b)/2*half*cam.aspect,sy=(c+d)/2*half
      g.x+=right.x*sx+up.x*sy;g.y+=right.y*sx+up.y*sy;g.z+=right.z*sx+up.z*sy
      g.dist*=Math.max((b-a)/2,(d-c)/2)/.955
    }
  }
  show(shot:string){this.near=1;this.shot=shot;this.selected='';this.aim();this.touch()}
  select(id:string){
    this.near=1
    this.selected=this.people.has(id)&&id!==OWNER?id:''
    this.aim();this.touch()
  }
  turn(az:number,pol=0){
    this.goal.az=Math.max(-.25,Math.min(1.3,this.goal.az+az))
    this.goal.pol=Math.max(.55,Math.min(1.22,this.goal.pol+pol))
    this.aim();this.touch()
  }
  // Returns false when the current view is already as wide as it goes.
  zoom(factor:number){
    const before=this.near
    this.near=Math.max(.35,Math.min(1,before*factor))
    this.aim();this.touch()
    return this.near!==before
  }
  hover(id:string){
    for(const [key,p] of this.people)p.hover=key===id
    this.canvas.style.cursor=id?'pointer':''
    this.touch()
  }
  screen(x:number,y:number,z:number):Anchor{
    const v=new Vector3(x,y,z).project(this.camera),{clientWidth:w,clientHeight:h}=this.canvas
    return {x:(v.x+1)/2*w,y:(1-v.y)/2*h}
  }
  person(id:string){
    const p=this.people.get(id)
    return p?.root.visible?this.screen(p.root.position.x,p.top,p.root.position.z):undefined
  }
  private hit(e:PointerEvent){
    const r=this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(new Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),this.camera)
    let best='',near=Infinity
    const v=new Vector3()
    for(const [id,p] of this.people)if(p.root.visible){
      v.copy(p.root.position).y+=1
      if(this.ray.ray.distanceToPoint(v)<.62){
        const d=v.distanceTo(this.camera.position)
        if(d<near){near=d;best=id}
      }
    }
    return best
  }
  private controls(){
    const c=this.canvas
    let at:{x:number;y:number;moved:boolean}|undefined
    c.addEventListener('pointerdown',e=>{at={x:e.clientX,y:e.clientY,moved:false}})
    c.addEventListener('pointermove',e=>{
      if(!at){if(e.pointerType==='mouse')this.onHover?.(this.hit(e));return}
      const dx=e.clientX-at.x,dy=e.clientY-at.y
      if(!at.moved&&Math.hypot(dx,dy)<6)return
      if(!at.moved){at.moved=true;c.setPointerCapture(e.pointerId)}
      this.turn(-dx*.005,e.pointerType==='mouse'?-dy*.003:0)
      at.x=e.clientX;at.y=e.clientY
    })
    c.addEventListener('pointerup',e=>{
      if(at&&!at.moved)this.onPick?.(this.hit(e))
      at=undefined
    })
    c.addEventListener('pointercancel',()=>{at=undefined})
    c.addEventListener('pointerleave',()=>{if(!at)this.onHover?.('')})
  }

  // Life
  private addCat(){
    const body=new Kit().box(0,.16,0,.26,.24,.5,'#e9963e').box(0,.24,-.05,.27,.05,.1,'#c4732a').box(0,.24,.1,.27,.05,.08,'#c4732a')
      .box(0,.3,.3,.3,.27,.26,'#f0a24a').box(-.1,.56,.3,.08,.1,.06,'#c4732a').box(.1,.56,.3,.08,.1,.06,'#c4732a')
      .box(-.07,.44,.435,.04,.06,.01,'#26313f').box(.07,.44,.435,.04,.06,.01,'#26313f').box(0,.38,.44,.05,.04,.02,'#f6c9b0')
    for(const x of [-.08,.08])for(const z of [-.18,.18])body.box(x,0,z,.08,.18,.08,'#fff3dd')
    this.tail=new Kit().box(0,0,0,.07,.36,.07,'#c4732a').mesh()
    this.tail.position.set(0,.34,-.26)
    this.cat.add(body.mesh(),this.tail)
  }
  private catSteps:{x:number;z:number}[]=[];private catRest=2
  private moveCat(dt:number,t:number){
    const p=this.cat.position,next=this.catSteps[0]
    if(!this.catRest&&next){
      const dx=next.x-p.x,dz=next.z-p.z,d=Math.hypot(dx,dz),move=dt*1.5
      if(d<=move)this.catSteps.shift()
      else{p.x+=dx/d*move;p.z+=dz/d*move;this.cat.rotation.y=Math.atan2(dx,dz)}
      p.y=Math.abs(Math.sin(t*9))*.04
      if(!this.catSteps.length)this.catRest=6+Math.random()*12
    }else{
      p.y=0
      this.catRest=Math.max(0,this.catRest-dt)
      if(!this.catRest&&!this.catSteps.length){
        const spots=[[6.8,16.5],[7.4,9.8],[13,16.6],[18,9.6],[24.6,16.2],[5.8,6.4],[14.2,6.4]] as const
        const [x,z]=spots[Math.floor(Math.random()*spots.length)]!
        this.catSteps=route(p,{x,z})
      }
    }
    this.tail.rotation.z=Math.sin(t*2.6)*.5
  }
  private stroll(t:number){
    for(const [id,s] of this.strolls)if(t>s.until){
      this.strolls.delete(id)
      const place=this.placements[id]
      if(place)this.send(this.people.get(id)!,place.spot)
    }
    if(t<this.nextStroll)return
    this.nextStroll=t+3+Math.random()*4
    const idle=Object.values(this.placements).filter(p=>p.mode==='free'&&!this.strolls.has(p.id)&&!this.people.get(p.id)?.moving&&this.selected!==p.id)
    const open=breaks.filter(b=>![...this.strolls.values()].some(s=>s.spot===b))
    // Most people stay at their desks. Table tennis needs a partner.
    if(idle.length<4||open.length<=1)return
    const one=idle[Math.floor(Math.random()*idle.length)]!
    const partner=open.filter(b=>b.pose==='play').length===1&&open.find(b=>b.pose==='play')
    const spot=partner||open[Math.floor(Math.random()*open.length)]!
    this.strolls.set(one.id,{spot,until:t+22+Math.random()*20})
    this.send(this.people.get(one.id)!,spot)
  }
  private step(dt:number){
    const t=this.time+=dt
    this.stroll(t)
    // In a meeting one person speaks at a time and the others look at them.
    const groups=new Map<number,string[]>()
    for(const p of Object.values(this.placements))if(p.mode==='meeting')groups.set(p.table!,[...groups.get(p.table!)??[],p.id])
    for(const ids of groups.values()){
      const seated=ids.filter(id=>!this.people.get(id)?.moving)
      const speaker=seated[Math.floor(t/4.5)%Math.max(1,seated.length)]
      for(const id of ids){
        const p=this.people.get(id);if(!p)continue
        p.act=id===speaker&&seated.length>1?'talk':'listen'
        p.watch=speaker&&id!==speaker?this.people.get(speaker)?.root.position:undefined
      }
    }
    const matrix=new Matrix4()
    let spark=0
    for(const [id,p] of this.people){
      const place=this.placements[id]
      if(place&&place.mode!=='meeting')p.watch=place.partner?this.people.get(place.partner)?.root.position:undefined
      p.update(dt,t)
      if(place?.mode==='live'&&!p.moving)for(let i=0;i<14&&spark<42;i++){
        const life=(t*.55+i/14)%1,s=Math.sin(life*Math.PI)
        const {x,z}=place.spot
        matrix.makeScale(s,s,s).setPosition(x+Math.sin(i*2.4+life*2)*.5,1.1+life*1.7,z+.95+Math.cos(i*3.1)*.2)
        this.sparks.setMatrixAt(spark++,matrix)
      }
    }
    this.sparks.visible=spark>0
    this.sparks.count=spark
    this.sparks.instanceMatrix.needsUpdate=true
    const players=breaks.filter(b=>b.pose==='play').map(b=>[...this.strolls].find(([,s])=>s.spot===b)?.[0])
    this.ball.visible=players.every(id=>id&&!this.people.get(id)!.moving)
    if(this.ball.visible){
      const swing=Math.sin(t*4.2)
      this.ball.position.set(17.5+swing*1.9,1+Math.abs(Math.cos(t*4.2))*.45,15.7+Math.sin(t*1.7)*.3)
    }
    if(this.burstAge<3){
      this.burstAge+=dt
      this.burst.forEach((b,i)=>{
        b.v.y-=dt*7;b.v.multiplyScalar(1-dt*1.1);b.p.addScaledVector(b.v,dt)
        if(b.p.y<.03){b.p.y=.03;b.v.set(0,0,0)}
        const s=this.burstAge>2.4?Math.max(0,(3-this.burstAge)/.6):1
        matrix.makeRotationFromEuler(this.camera.rotation.clone().set(b.spin+t*6,b.spin,t*4)).scale(new Vector3(s,s,s)).setPosition(b.p)
        this.confetti.setMatrixAt(i,matrix)
      })
      this.confetti.instanceMatrix.needsUpdate=true
    }else this.confetti.visible=false
    this.moveCat(dt,t)
    if(this.facts)this.office.servers(t,this.facts.linked,this.facts.running)
  }
  private glide(dt:number){
    let far=0
    const k=this.still?1:1-Math.exp(-dt*4.2)
    for(const key of Object.keys(this.view) as (keyof typeof this.view)[]){
      const d=this.goal[key]-this.view[key]
      this.view[key]+=d*k
      far=Math.max(far,Math.abs(d))
    }
    put(this.camera,this.view)
    const p=this.selected&&this.people.get(this.selected)
    this.ring.visible=!!p
    if(p){
      this.ring.position.set(p.root.position.x,.03,p.root.position.z)
      if(p.moving){this.goal.x=p.root.position.x;this.goal.z=p.root.position.z}
      else this.aim()
    }
    return far>.004
  }
  private touch(){this.dirty=true;this.wake()}
  private wake=()=>{
    if(!this.frame&&this.seen&&!document.hidden){this.last=performance.now();this.frame=requestAnimationFrame(this.loop)}
  }
  // Below 10 frames a second for a few seconds: drop shadows first, then stop the motion.
  private measure(ms:number){
    if(this.insist||this.still||ms>1500){this.frames=this.slow=0;return}
    this.frames++
    this.slow+=ms
    if(this.slow<2500)return
    if(this.frames/this.slow<.01){
      if(this.lean)this.onSlow?.()
      else{this.lean=true;this.sun.castShadow=false;this.renderer.setPixelRatio(1);this.resize()}
    }
    this.frames=this.slow=0
  }
  private loop=(now:number)=>{
    this.frame=0
    if(!this.seen||document.hidden)return
    this.measure(now-this.last)
    const dt=Math.min(.1,(now-this.last)/1000)
    this.last=now
    this.carry+=dt
    // Ambient life runs at 30 frames a second. Camera moves use every frame.
    if(this.carry>=(this.hold>0?0:.031)){
      const step=this.carry
      this.carry=0
      if(this.still){
        // Settle poses without playing them.
        if(this.dirty)for(const p of this.people.values())for(let i=0;i<8;i++)p.update(.1,p.id.length)
      }else this.step(step)
      this.hold=this.glide(step)?.25:Math.max(0,this.hold-step)
      if(!this.still||this.dirty||this.hold>0){
        this.dirty=false
        this.renderer.render(this.scene,this.camera)
        this.onFrame?.()
      }
    }
    if(!this.frame&&(!this.still||this.hold>0||this.dirty))this.frame=requestAnimationFrame(this.loop)
  }
  pause(value:boolean){
    this.still=value
    if(value){
      // Frozen effects could look like work that is still running.
      this.sparks.visible=this.confetti.visible=this.ball.visible=false
      this.burstAge=9
    }
    if(value)for(const [id,p] of this.people){
      this.strolls.delete(id)
      const place=this.placements[id]
      if(place){p.place(place.spot);memory.set(id,place.spot)}
    }
    this.touch()
  }
  end(){
    cancelAnimationFrame(this.frame)
    this.seen=false
    document.removeEventListener('visibilitychange',this.wake)
    this.sizer.disconnect();this.observer.disconnect()
    dispose(this.scene)
    this.office.end()
    this.renderer.dispose()
    // Browsers allow only a few live contexts.
    this.renderer.forceContextLoss()
  }
}

function put(camera:PerspectiveCamera,{az,pol,dist,x,y,z}:{az:number;pol:number;dist:number;x:number;y:number;z:number}){
  camera.position.set(x+Math.sin(az)*Math.sin(pol)*dist,y+Math.cos(pol)*dist,z+Math.cos(az)*Math.sin(pol)*dist)
  camera.lookAt(x,y,z)
  camera.updateMatrixWorld()
}
function halo(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')!
  ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(32,32,26,0,7);ctx.stroke()
  ctx.fillStyle='#fff5';ctx.fill()
  return new CanvasTexture(canvas)
}
