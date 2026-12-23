import {flushSync} from 'react-dom'

// Lets the browser move what changed: pages crossfade and task cards travel between columns.
export function glide(update:()=>void,when=true,cards=false){
  let off=false
  try{off=localStorage.getItem('office.display.motion')==='off'}catch{/* Optional preference. */}
  if(!when||off||document.hidden||!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches){update();return}
  // Cards get a name only while they may move, so page changes stay cheap.
  const root=document.documentElement
  if(cards)root.dataset.glide='cards'
  const run=document.startViewTransition(()=>flushSync(update))
  // A newer change may replace this one. That is not an error.
  for(const step of [run.ready,run.updateCallbackDone])step.catch(()=>{})
  const clean=()=>{if(cards)delete root.dataset.glide}
  run.finished.then(clean,clean)
}
