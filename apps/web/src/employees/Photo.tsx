import {useEffect,useRef,useState} from 'react'
import type {Translate} from '../dashboard/Projects'

const key = (id:string) => 'office:thumbnail:v1:'+id
export function photo(id:string) {
  try { return localStorage.getItem(key(id)) || '' } catch { return '' }
}

// Check dimensions before asking the browser to decode the original raster.
async function thumbnail(file:File) {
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
  const bitmap=await createImageBitmap(file)
  try {
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=256
    const ctx=canvas.getContext('2d')!
    const side=Math.min(bitmap.width,bitmap.height)
    ctx.fillStyle='#e1f3ec'
    ctx.fillRect(0,0,256,256)
    ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256)
    return canvas.toDataURL('image/jpeg',0.86).split(',')[1]
  } finally { bitmap.close() }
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

export function Photo({id,t,close}:{id:string;t:Translate;close:()=>void}) {
  const [value,set]=useState(()=>photo(id))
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
    <label>{t('صورة PNG أو JPEG حتى ٤ ميجابايت و١٢ ميجابكسل','PNG or JPEG up to 4 MB and 12 MP')}
      <input type="file" accept="image/jpeg,image/png" data-testid="photo-file" disabled={loading} onChange={async e=>{
        const file=e.target.files?.[0]
        if (!file) return
        wait(true); fail(''); set('')
        try { set(await thumbnail(file)) }
        catch { fail(t('جرّب صورة أصغر، بحد أقصى ٤٠٩٦ بكسل لكل ضلع.','Try a smaller image, up to 4096 pixels per side.')) }
        finally { wait(false) }
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {value && <Face value={value}/>}
    <button data-testid="photo-save" className="primary" disabled={loading||!value} onClick={()=>save(value)}>{t('حفظ على الجهاز','Save on device')}</button>
    {photo(id) && <button data-testid="photo-remove" disabled={loading} onClick={()=>save('')}>{t('إزالة الصورة والرجوع للرسم','Remove photo and restore illustration')}</button>}
  </section>
}
