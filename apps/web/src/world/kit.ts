import * as THREE from 'three'

// Collects plain boxes and turns them into one mesh, so a whole room costs one draw call.
export class Kit {
  private p:number[]=[];private n:number[]=[];private c:number[]=[];private ix:number[]=[]
  private color=new THREE.Color()
  // x and z are the centre, y is the bottom.
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,turn=0){
    this.color.set(color)
    const cos=Math.cos(turn),sin=Math.sin(turn)
    for(const [nx,ny,nz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]] as const){
      const base=this.p.length/3
      const u=nx?[0,0,1]:[1,0,0],v=ny?[0,0,1]:[0,1,0]
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const){
        const X=(nx+u[0]!*a+v[0]!*b)*w/2,Y=(ny+u[1]!*a+v[1]!*b)*h/2,Z=(nz+u[2]!*a+v[2]!*b)*d/2
        this.p.push(x+X*cos+Z*sin,y+h/2+Y,z-X*sin+Z*cos)
        this.n.push(nx*cos+nz*sin,ny,-nx*sin+nz*cos)
        this.c.push(this.color.r,this.color.g,this.color.b)
      }
      const flip=nx-ny+nz<0
      this.ix.push(...(flip?[0,2,1,0,3,2]:[0,1,2,0,2,3]).map(i=>base+i))
    }
    return this
  }
  mesh(material:THREE.Material=solid()){
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3))
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3))
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3))
    g.setIndex(this.ix)
    const mesh=new THREE.Mesh(g,material)
    mesh.castShadow=mesh.receiveShadow=true
    return mesh
  }
}
export const solid=()=>new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})

// A crisp pixel texture drawn on a small canvas.
export function pixels(w:number,h:number,draw:(box:(c:string,x:number,y:number,w:number,h:number)=>void,ctx:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')!
  draw((c,x,y,a,b)=>{ctx.fillStyle=c;ctx.fillRect(x,y,a,b)},ctx)
  const texture=new THREE.CanvasTexture(canvas)
  texture.magFilter=THREE.NearestFilter
  texture.colorSpace=THREE.SRGBColorSpace
  return texture
}

export function dispose(root:THREE.Object3D){
  root.traverse(node=>{
    const mesh=node as THREE.Mesh
    mesh.geometry?.dispose()
    for(const m of [mesh.material].flat())if(m){
      (m as THREE.MeshBasicMaterial).map?.dispose()
      m.dispose()
    }
  })
}
