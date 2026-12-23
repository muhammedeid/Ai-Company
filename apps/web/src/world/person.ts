import * as THREE from 'three'
import {look} from '../employees/look'
import {Kit,pixels,solid} from './kit'
import type {Point,Pose,Spot} from './plan.mjs'

export type Act='type'|'read'|'talk'|'listen'|'wait'|'review'|'rest'|'greet'|'away'
const ease=(value:number,goal:number,dt:number,rate=9)=>value+(goal-value)*Math.min(1,dt*rate)

function face(style:number,extra:number,skin:string,hair:string){
  return pixels(16,16,box=>{
    box(skin,0,0,16,16)
    box(hair,0,0,16,3)
    if(style===1)box(hair,0,3,5,2)
    if(style===2){box(hair,0,3,2,9);box(hair,14,3,2,9)}
    if(style===3){box(hair,0,3,2,3);box(hair,14,3,2,3);box(hair,3,12,10,4);box(hair,2,10,2,4);box(hair,12,10,2,4);box(skin,6,12,4,1)}
    box('#352736',4,7,2,3);box('#352736',10,7,2,3)
    box('#ffffff',4,7,1,1);box('#ffffff',10,7,1,1)
    box('#aa4d45',6,12,4,1)
    if(style!==3){box('#ef8f7a',2,10,2,1);box('#ef8f7a',12,10,2,1)}
    if(extra===0){
      for(const x of [3,9]){box('#332842',x,6,4,1);box('#332842',x,10,4,1);box('#332842',x,6,1,5);box('#332842',x+3,6,1,5)}
      box('#332842',7,8,2,1)
    }
  })
}

// A saved employee picture becomes the face.
async function portrait(value:string,material:THREE.MeshLambertMaterial){
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0))
  const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
  const old=material.map
  const texture=pixels(256,256,(_,ctx)=>ctx.drawImage(image,0,0,256,256))
  image.close()
  texture.magFilter=THREE.LinearFilter
  material.map=texture
  material.needsUpdate=true
  old?.dispose()
}

export class Person {
  root=new THREE.Group()
  private body=new THREE.Group();private head=new THREE.Group()
  private legs:THREE.Group[]=[];private arms:THREE.Group[]=[]
  private folder:THREE.Mesh;private cup:THREE.Mesh;private paddle:THREE.Mesh
  private path:Point[]=[];private spot:Spot
  private stride=0;private lift=0;private sit=0;private jump=0
  private angle:number
  act:Act='rest'
  // Where the head should turn while listening.
  watch?:THREE.Vector3
  hover=false
  // Seconds before leaving, and a faster pace for the first arrival.
  delay=0
  hurry=1
  constructor(public id:string,private seed:number,spot:Spot,options:{owner?:boolean;picture?:string}={}){
    const {skin,hair,outfit,style,extra}=options.owner?{skin:'#d8935f',hair:'#2b2530',outfit:'#1f2f45',style:0,extra:2}:look(seed)
    this.spot=spot
    this.angle=spot.face
    const torso=new Kit().box(0,0,0,.5,.52,.32,outfit).box(0,.4,.02,.2,.13,.31,'#fff3dd')
    if(options.owner)torso.box(0,.12,.165,.09,.36,.02,'#e9b949')
    else torso.box(.14,.3,.165,.1,.09,.02,'#fff3dd')
    const chest=torso.mesh()
    chest.position.y=.42
    const skull=new Kit()
    skull.box(0,0,0,.64,.58,.58,skin)
    skull.box(0,.5,-.01,.7,.14,.64,hair).box(0,.16,-.27,.7,.42,.12,hair)
    if(style===0)skull.box(-.18,.6,.12,.3,.12,.34,hair).box(.14,.62,-.06,.34,.1,.36,hair)
    if(style===1)skull.box(.08,.62,0,.48,.12,.5,hair).box(-.33,.3,.02,.06,.28,.5,hair).box(.33,.3,.02,.06,.28,.5,hair)
    if(style===2)skull.box(-.34,-.06,-.04,.1,.64,.5,hair).box(.34,-.06,-.04,.1,.64,.5,hair).box(0,-.08,-.29,.7,.4,.12,hair)
    if(style===3)skull.box(0,.62,-.04,.5,.08,.46,hair)
    if(extra===1)skull.box(0,.66,0,.78,.07,.12,'#203c58').box(-.38,.14,0,.1,.26,.24,'#203c58').box(.38,.14,0,.1,.26,.24,'#203c58').box(-.38,.18,0,.12,.16,.14,'#65eed1').box(.38,.18,0,.12,.16,.14,'#65eed1')
    this.head.add(skull.mesh())
    const mask=new THREE.MeshLambertMaterial({map:face(style,extra,skin,hair)})
    const front=new THREE.Mesh(new THREE.PlaneGeometry(.62,.57),mask)
    front.position.set(0,.29,.296)
    this.head.add(front)
    if(options.picture)void portrait(options.picture,mask).catch(()=>{})
    this.head.position.y=.95
    for(const side of [-1,1]){
      const leg=new THREE.Group(),arm=new THREE.Group()
      leg.add(new Kit().box(0,-.4,0,.19,.4,.22,'#2c3a52').box(0,-.42,.05,.2,.1,.32,'#f4efe6').mesh())
      leg.position.set(side*.13,.42,0)
      arm.add(new Kit().box(0,-.3,0,.15,.34,.2,outfit).box(0,-.42,0,.14,.13,.17,skin).mesh())
      arm.position.set(side*.33,.88,0)
      this.legs.push(leg);this.arms.push(arm)
      this.body.add(leg,arm)
    }
    this.folder=new Kit().box(0,-.5,.16,.36,.05,.28,'#f2b84b').box(0,-.45,.16,.32,.02,.25,'#fffaf0').mesh()
    this.cup=new Kit().box(0,-.5,.12,.15,.18,.15,'#fffaf0').box(0,-.34,.12,.11,.03,.11,'#6b3f2a').mesh()
    this.paddle=new Kit().box(0,-.62,.02,.26,.26,.04,'#d8493f').box(0,-.44,.02,.06,.12,.05,'#a9713d').mesh()
    this.arms[1]!.add(this.folder,this.cup,this.paddle)
    this.body.add(chest,this.head)
    this.root.add(this.body)
    this.root.scale.setScalar(1.14)
    this.root.position.set(spot.x,0,spot.z)
    this.root.rotation.y=spot.face
    this.root.userData.person=id
    this.sit=spot.pose==='sit'?1:0
  }
  get moving(){return this.path.length>0}
  get pose():Pose{return this.spot.pose}
  at(spot:Spot){return this.spot.x===spot.x&&this.spot.z===spot.z}
  place(spot:Spot){
    this.path=[];this.spot=spot
    this.root.position.set(spot.x,0,spot.z)
    this.angle=this.root.rotation.y=spot.face
    this.sit=spot.pose==='sit'?1:0
  }
  walk(path:Point[],spot:Spot){this.path=path.slice();this.spot=spot}
  cheer(){this.jump=1.4}
  get top(){return this.root.position.y+2.2-this.sit*.12}

  update(dt:number,t:number){
    const k=t+this.seed*1.37
    const [left,right]=this.arms as [THREE.Group,THREE.Group],[l,r]=this.legs as [THREE.Group,THREE.Group]
    let armL=0,armR=0,spread=.06,nod=0,look=0,tilt=0
    this.delay=Math.max(0,this.delay-dt)
    const next=this.delay?undefined:this.path[0]
    if(next){
      const p=this.root.position,dx=next.x-p.x,dz=next.z-p.z,d=Math.hypot(dx,dz),move=dt*2.7*this.hurry
      if(d<=move){p.x=next.x;p.z=next.z;this.path.shift()}
      else{p.x+=dx/d*move;p.z+=dz/d*move;this.angle=Math.atan2(dx,dz)}
      this.stride+=dt*11*Math.sqrt(this.hurry)
      if(!this.path.length)this.hurry=1
      const swing=Math.sin(this.stride)*.75
      l.rotation.x=swing;r.rotation.x=-swing
      armL=-swing*.8;armR=this.folder.visible?-1.1:swing*.8
      this.lift=Math.abs(Math.cos(this.stride))*.06
      this.sit=ease(this.sit,0,dt,12)
    }else{
      this.angle=this.spot.face
      this.sit=ease(this.sit,this.spot.pose==='sit'?1:0,dt)
      l.rotation.x=r.rotation.x=-1.5*this.sit
      this.lift=0
      const seated=this.spot.pose==='sit'
      if(this.act==='type'){
        armL=-1.15+Math.sin(k*17)*.13;armR=-1.15+Math.sin(k*17+2.2)*.13
        nod=.12+Math.sin(k*2.1)*.03;look=Math.sin(k*.9)*.1
      }else if(this.act==='read'){
        armL=armR=-1.05;nod=.16;look=Math.sin(k*.5)*.16
      }else if(this.act==='talk'){
        armL=-.9+Math.sin(k*3.1)*.45;armR=-.9+Math.sin(k*2.6+1)*.5
        spread=.18;nod=Math.sin(k*5)*.06
      }else if(this.act==='listen'){
        armL=armR=seated?-.95:0;nod=Math.max(0,Math.sin(k*1.4))*.12
      }else if(this.act==='review'){
        armL=-1.35+Math.sin(k*1.7)*.2;armR=-.2;tilt=.12;nod=.2
      }else if(this.act==='wait'){
        armR=-1.15;look=Math.sin(k*.6)*.3;nod=Math.sin(k*1.2)*.04
      }else if(this.act==='greet'){
        armR=-2.7+Math.sin(k*8)*.28;armL=seated?-.95:0;spread=.2
      }else if(this.spot.pose==='drink'){
        const sip=Math.max(0,Math.sin(k*.7))**6
        armR=-1-sip*.9;nod=-sip*.18;look=Math.sin(k*.4)*.3
      }else if(this.spot.pose==='play'){
        armR=-1.3+Math.sin(t*4.2+(this.spot.face>0?0:Math.PI))*.8;armL=-.5
        this.lift=Math.abs(Math.sin(t*4.2))*.04
      }else{
        const stretch=Math.max(0,Math.sin(k*.23))**24
        armL=armR=(seated?-.9:0)-stretch*1.9
        look=Math.sin(k*.45)*.38;nod=Math.sin(k*1.1)*.04-stretch*.2
      }
      if(this.watch&&this.act!=='talk'){
        const p=this.root.position
        let a=Math.atan2(this.watch.x-p.x,this.watch.z-p.z)-this.angle
        a=Math.atan2(Math.sin(a),Math.cos(a))
        look=Math.max(-.9,Math.min(.9,a))
      }
    }
    if(this.hover&&!next&&this.act!=='type'){armR=-2.7+Math.sin(k*9)*.3;spread=.2}
    if(this.jump>0){
      this.jump=Math.max(0,this.jump-dt)
      this.lift=Math.abs(Math.sin(this.jump*9))*.35;armL=armR=-2.9;spread=.3
    }
    left.rotation.x=ease(left.rotation.x,armL,dt,14);right.rotation.x=ease(right.rotation.x,armR,dt,14)
    left.rotation.z=ease(left.rotation.z,-spread,dt);right.rotation.z=ease(right.rotation.z,spread,dt)
    this.head.rotation.x=ease(this.head.rotation.x,nod,dt,8)
    this.head.rotation.y=ease(this.head.rotation.y,look,dt,5)
    this.body.rotation.x=ease(this.body.rotation.x,tilt,dt,6)
    this.body.position.y=this.lift+this.sit*.12
    const breath=1+Math.sin(k*1.9)*.012
    this.body.scale.set(1,breath,1)
    const turn=Math.atan2(Math.sin(this.angle-this.root.rotation.y),Math.cos(this.angle-this.root.rotation.y))
    this.root.rotation.y+=turn*Math.min(1,dt*10)
    this.folder.visible=this.act==='wait'
    this.cup.visible=!next&&this.spot.pose==='drink'
    this.paddle.visible=!next&&this.spot.pose==='play'
  }
}
