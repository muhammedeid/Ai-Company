// The four actions of an acceptance check: type, click, shows and lacks.
// The build on GitHub and the Office on its own computer both use this file, so they judge a page alike.
// Written by the AI Office. The Office replaces this file when it uploads a delivery.
import {setTimeout as delay} from 'node:timers/promises'

// Runs inside the page. Numbers match as whole values: 43.2 is not found in 43.25 or 143.2.
function onPage(kind,id,text){
  const e=document.getElementById(id)
  const seen=!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'
  const plain=s=>String(s??'').normalize('NFKC').replace(/[\u0660-\u0669]/g,d=>d.charCodeAt(0)-0x660).replace(/[\u06f0-\u06f9]/g,d=>d.charCodeAt(0)-0x6f0)
    .replace(/\u066b/g,'.').replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g,'').replace(/(\d)[,\u066c](?=\d{3}(?!\d))/g,'$1').replace(/\s+/g,' ').trim()
  if(kind==='has'){
    if(!e)return ''
    if(!seen)return false
    const all=plain(e.tagName==='SELECT'?e.selectedOptions[0]?.text:/^(INPUT|TEXTAREA)$/.test(e.tagName)?e.value:e.innerText),part=plain(text)
    for(let at=all.indexOf(part);at>=0;at=all.indexOf(part,at+1)){
      const before=all.slice(0,at),after=all.slice(at+part.length)
      if((!/^\d/.test(part)||!/\d\.?$|(^|[^\p{L}\d])[-\u2212]$/u.test(before))&&(!/\d$/.test(part)||!/^\.?\d/.test(after)))return true
    }
    return false
  }
  const fire=(...names)=>{for(const n of names)e.dispatchEvent(new Event(n,{bubbles:true}))}
  if(kind==='changed')return fire('change')
  if(!seen||e.disabled||kind==='type'&&e.readOnly)return ''
  if(kind==='ready')return 'done'
  e.scrollIntoView({block:'center'})
  if(kind==='click'){e.click();return 'done'}
  if(!/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))return ''
  e.focus()
  const typed=e.tagName!=='SELECT'&&(e.tagName==='TEXTAREA'||/^(text|search|number|tel|email|url|password)$/.test(e.type))
  if(typed&&text){e.select();return 'keys'}
  const option=e.tagName==='SELECT'&&[...e.options].find(o=>o.value===text||plain(o.text)===plain(text))
  if(e.tagName==='SELECT'&&!option)return ''
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,option?option.value:text)
  fire('input','change')
  return 'done'
}
export async function act({do:action,id,text=''},value,send){
  const ask=kind=>value('('+onPage+')('+[kind,id,text].map(x=>JSON.stringify(x)).join()+')')
  if(['click','type'].includes(action)){
    // A press can open this place a moment later, as a person would see it.
    const first=action==='click'?'ready':action
    let how=await ask(first)
    for(let i=0;!how&&i<20;i++){await delay(100);how=await ask(first)}
    // It is pressed only once. The answer can get lost when the press leads to another page.
    if(how&&action==='click')how=await ask(action)??'done'
    if(how==='keys'){await send('Input.insertText',{text});await ask('changed')}
    return !!how
  }
  // A result can arrive a moment later. Text that must be absent is read after that moment.
  if(action==='lacks'){await delay(500);return await ask('has')===false}
  for(let i=0;action==='shows'&&i<30;i++){
    if(await ask('has')===true)return true
    await delay(100)
  }
  return false
}
