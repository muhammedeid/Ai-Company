import './photo.css'
import {useEffect,useRef,useState} from 'react'
import type {Translate} from '../dashboard/Projects'

const key = (id:string) => 'office:thumbnail:v1:'+id
export function photo(id:string) {
  try { return localStorage.getItem(key(id)) || '' } catch { return '' }
}

// Check dimensions before asking the browser to decode the original raster.
async function decode(file:File) {
  if (file.size>4*1024*1024) throw Error()
  const bytes = new DataView(await file.arrayBuffer())
  let width=0, height=0
  if (bytes.getUint32(0)===0x89504e47 && bytes.getUint32(4)===0x0d0a1a0a && bytes.getUint32(12)===0x49484452) {
    width=bytes.getUint32(16)
    height=bytes.getUint32(20)
  } else if (bytes.getUint16(0)===0xffd8) {
    for (let pos=2; pos<bytes.byteLength-9;) {
      if (bytes.getUint8(pos)!==255) break
      const marker=bytes.getUint8(pos+1)
      if ([192,193,194].includes(marker)) {
        height=bytes.getUint16(pos+5)
        width=bytes.getUint16(pos+7)
        break
      }
      if (marker===218) break
      pos+=2+bytes.getUint16(pos+2)
    }
  }
  if (!width || !height || width>4096 || height>4096 || width*height>12000000) throw Error()
  return createImageBitmap(file)
}

function square() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=256
  return canvas
}
const center={zoom:1,x:0,y:0}
function crop(image:ImageBitmap,{zoom,x,y}:typeof center) {
  const canvas=square()
  const ctx=canvas.getContext('2d')!
  const size=Math.min(image.width,image.height)/zoom
  ctx.fillStyle='#e1f3ec'
  ctx.fillRect(0,0,256,256)
  ctx.drawImage(image,(image.width-size)*(x+100)/200,(image.height-size)*(y+100)/200,size,size,0,0,256,256)
  return canvas.toDataURL('image/jpeg',0.86).split(',')[1]!
}

const looks=[
  ['Mint','نعناع','#baf0dc','#b76843','#302742','#236861'],
  ['Apricot','مشمش','#ffe2bc','#ffce9f','#b34a39','#6e3b7c'],
  ['Sky','سما','#b8e3ff','#75412f','#201b32','#28549d'],
  ['Iris','سوسن','#ded0ff','#edab74','#483454','#493399'],
  ['Rose','ورد','#ffcedf','#9a573c','#ffe3a3','#86314f'],
  ['Lemon','ليمون','#fff1ac','#f6c595','#263f49','#247887']
] as const

// Draw the six portraits on an integer grid. Store the same thumbnail format as uploads.
function portraits() {
  return looks.map(([en,ar,bg,skin,hair,shirt],i)=>{
    const canvas=square()
    const ctx=canvas.getContext('2d')!
    const ink='#241b30', light='#fff5e2'
    const box=(c:string,x:number,y:number,w:number,h:number)=>{ctx.fillStyle=c;ctx.fillRect(x*8,y*8,w*8,h*8)}
    box(bg,0,0,32,32)
    box(light,3,7,3,1);box(light,4,6,1,3)
    box(light,26,20,3,1);box(light,27,19,1,3)
    // Silhouettes: curls, bob, fade, bun, waves and a side part.
    if(i===0) for(const [x,y] of [[5,8],[7,5],[11,3],[17,3],[21,5],[23,9]] as const) box(hair,x,y,5,6)
    if(i===1){box(hair,6,9,20,14);box(hair,5,20,22,4)}
    if(i===3){box(hair,13,1,8,6);box(hair,11,2,12,4);box(shirt,12,5,10,2)}
    if(i===4){box(hair,6,9,20,10);box(hair,5,17,22,6);box(hair,7,21,18,5)}
    box(shirt,8,26,16,6);box(shirt,5,28,22,4);box(shirt,3,30,26,2)
    box(light,11,26,10,2);box(light,13,28,6,2)
    box(skin,13,22,6,6);box('#69394a',13,24,6,1)
    box(hair,8,8,16,9);box(hair,10,6,12,3);box(hair,12,5,8,2)
    box(skin,9,11,14,11);box(skin,11,22,10,2)
    box(skin,7,15,18,4)
    if(i===0){box(hair,8,9,8,4);box(hair,18,9,5,3)}
    if(i===1){box(hair,9,10,14,3);box(hair,17,11,2,3)}
    if(i===2){box(hair,9,7,14,3);box(skin,10,10,12,2)}
    if(i===3){box(hair,9,10,4,2);box(hair,20,10,3,2);box('#ffda72',7,18,2,3);box('#ffda72',23,18,2,3)}
    if(i===4){box(hair,9,8,10,4);box(hair,9,11,5,3);box(hair,22,10,2,5)}
    if(i===5){box(hair,10,5,9,6);box(hair,8,7,5,6);box(hair,11,4,7,2)}
    if(i===0||i===3||i===5){
      for(const x of [9,17]){box(ink,x,14,6,5);box('#f3ede2',x+1,15,4,3)}
      box(ink,15,15,2,1)
    }
    for(const x of [12,19]){box(ink,x,15,1,2);box(ink,x-1,13,3,1)}
    box('#c15d59',10,19,2,1);box('#c15d59',20,19,2,1)
    if(i===5){box(hair,9,19,2,3);box(hair,21,19,2,3);box(hair,11,22,10,2)}
    box(ink,14,20,4,1);box(ink,13,19,1,1);box(ink,18,19,1,1)
    return {ar,en,value:canvas.toDataURL('image/jpeg',0.97).split(',')[1]!}
  })
}

export function Face({value}:{value:string}) {
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    let stopped=false
    async function draw() {
      const bytes=Uint8Array.from(atob(value), c=>c.charCodeAt(0))
      const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
      if(!stopped) ref.current?.getContext('2d')?.drawImage(image,0,0)
      image.close()
    }
    void draw().catch(()=>{})
    return ()=>{ stopped=true }
  },[value])
  return <canvas width="256" height="256" aria-hidden="true" className="office-photo" ref={ref}/>
}

// A saved picture drawn as the head of a pixel employee.
export function PixelHead({value}:{value:string}) {
  return <span className="pixel-portrait"><Face value={value}/></span>
}

export function Photo({id,t,close}:{id:string;t:Translate;close:()=>void}) {
  const [value,set]=useState(()=>photo(id))
  const [choices]=useState(portraits)
  const image=useRef<ImageBitmap|null>(null)
  const mounted=useRef(false)
  const [position,move]=useState(center)
  useEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false; image.current?.close(); image.current=null}
  },[])
  function adjust(next:typeof center) {
    if(!image.current) return
    move(next)
    set(crop(image.current,next))
  }
  const [error,fail]=useState('')
  const [loading,wait]=useState(false)
  function save(next:string) {
    try {
      if (next) localStorage.setItem(key(id),next)
      else localStorage.removeItem(key(id))
      close()
    } catch { fail(t('المتصفح منع حفظ الصورة.','Browser storage unavailable.')) }
  }
  return <section className="photo-editor">
    <p>{t('الصورة المصغّرة بتتحفظ في المتصفح ده بس وبتفضل بعد القفل. أي حد على نفس حساب المتصفح ممكن يشوفها.','Only a thumbnail stays in this browser. It remains after lock and is visible to others using this browser profile.')}</p>
    <div className="portrait-options" role="group" aria-label={t('اختار شخصية','Choose a character')}>
      {choices.map(choice=><button type="button" key={choice.en} disabled={loading}
        aria-label={t(choice.ar,choice.en)} aria-pressed={value===choice.value}
        data-testid={'portrait-'+choice.en.toLowerCase()} onClick={()=>{
          image.current?.close(); image.current=null; fail(''); set(choice.value)
        }}><Face value={choice.value}/></button>)}
    </div>
    <label>{t('صورة PNG أو JPEG حتى ٤ ميجابايت و١٢ ميجابكسل','PNG or JPEG up to 4 MB and 12 MP')}
      <input type="file" accept="image/jpeg,image/png" data-testid="photo-file" disabled={loading} onChange={async e=>{
        const file=e.target.files?.[0]
        if (!file) return
        e.currentTarget.value=''
        wait(true); fail('')
        try {
          const source=await decode(file)
          if(!mounted.current){source.close();return}
          image.current?.close()
          image.current=source
          adjust(center)
        }
        catch { fail(t('جرّب صورة أصغر، بحد أقصى ٤٠٩٦ بكسل لكل ضلع.','Try a smaller image, up to 4096 pixels per side.')) }
        finally { wait(false) }
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {value && <div className="portrait-stage">
      <Face value={value}/>
      {image.current && <div className="portrait-controls">
        {(['zoom','x','y'] as const).map(axis=><label key={axis}>
          {axis==='zoom'?t('تكبير','Zoom'):axis==='x'?t('أفقي','Horizontal'):t('رأسي','Vertical')}
          <input type="range" dir="ltr" data-testid={'photo-'+axis} min={axis==='zoom'?1:-100}
            max={axis==='zoom'?4:100} step={axis==='zoom'?0.05:1} value={position[axis]}
            onChange={e=>adjust({...position,[axis]:e.currentTarget.valueAsNumber})}/>
        </label>)}
        <button type="button" onClick={()=>adjust(center)}>{t('إعادة توسيط','Reset crop')}</button>
      </div>}
    </div>}
    <button data-testid="photo-save" className="primary" disabled={loading||!value} onClick={()=>save(value)}>{t('حفظ على الجهاز','Save on device')}</button>
    {photo(id) && <button data-testid="photo-remove" disabled={loading} onClick={()=>save('')}>{t('إزالة الصورة والرجوع للرسم','Remove photo and restore illustration')}</button>}
  </section>
}
