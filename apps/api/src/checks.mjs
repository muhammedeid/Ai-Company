import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {act} from '../../../scripts/delivery-gate/steps.mjs'
import {describe} from './acceptance.mjs'
import {visible} from './artifacts.mjs'
import {openSite} from './browser.mjs'

// The Office runs the tester's checks on its own computer first, so that a wrong page or a wrong check is known
// before anyone reviews or uploads it. The steps and the size of the window are those of the build on GitHub,
// and the answer of that build stays the one that counts.
const view={name:'desktop',width:1280,height:760}
const together=4,longest=30000

// A result belongs to one version of a page and to exactly these steps.
export const checkId=({page,steps})=>createHash('sha256').update(JSON.stringify([page,steps])).digest('hex').slice(0,24)

// Runs inside the page: what is really at the place where a step failed.
function there(id){
  const e=document.getElementById(id),cut=s=>String(s??'').replace(/\s+/g,' ').trim().slice(0,120)
  if(!e)return {sees:'missing'}
  if(!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')return {sees:'hidden'}
  const field=/^(INPUT|TEXTAREA)$/.test(e.tagName),list=e.tagName==='SELECT'
  return {sees:'text',text:cut(list?e.selectedOptions[0]?.text:field?e.value:e.innerText),off:!!e.disabled||!!e.readOnly,tag:e.tagName.toLowerCase(),
    ...(list?{options:[...e.options].slice(0,8).map(o=>cut(o.text).slice(0,40))}:{})}
}
function met(step,{sees,text,off,tag,options}){
  if(sees!=='text'||['shows','lacks'].includes(step.do))return {sees,...(text?{text}:{})}
  return off?{sees:'off'}:options?{sees:'options',text:options.join(' | ')}:{sees:'kind',text:tag}
}

// site: an open closed browser. Returns one result for each check: {} when it passed, otherwise the step that failed
// and what the page had there. A check without a result says nothing about the page.
export async function runChecks(site,checks,patience=10000){
  const results={},queue=[...checks]
  async function one(check){
    let slip=''
    const tab=await site.tab(view,text=>{if(!slip&&text.startsWith('script error: '))slip=text.slice(14)}),end=Date.now()+longest
    // A press can lead to another page. A question that falls into that moment has no answer, in the build as well.
    const send=(...all)=>tab.ask(...all).catch(error=>{if(!error.answered)throw error})
    const value=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true},patience))?.result.value
    let n=0
    try{
      await tab.open(check.page)
      await delay(300)
      for(;n<check.steps.length;n++){
        if(Date.now()>end)return {step:n+1,sees:'stuck'}
        if(await act(check.steps[n],value,send))continue
        // A page that is just leaving answers a moment later. One that never answers says nothing about this check.
        let place
        for(let i=0;!place&&i<10;i++){if(i)await delay(200);place=await value('('+there+')('+JSON.stringify(check.steps[n].id)+')')}
        if(!place)throw Error('camera')
        const {text,...found}=met(check.steps[n],place)
        return {step:n+1,...found,...(text?{text:visible(text)}:{})}
      }
      // The build counts this as a failure too.
      return slip?{step:n,sees:'error',text:visible(slip.slice(0,160))}:{}
    }catch(error){
      if(error.message!=='frozen')throw error
      return {step:Math.min(n+1,check.steps.length),sees:'stuck'}
    }finally{await tab.close().catch(()=>{})}
  }
  await Promise.all(Array.from({length:Math.min(together,queue.length)},async()=>{
    // One that breaks off takes nothing from the others.
    for(let check;check=queue.shift();)try{results[checkId(check)]=await one(check)}catch{/* It stays without a result. */}
  }))
  return results
}

// A page that a build step has to make first cannot be opened from its source.
export const needsBuild=files=>files.some(f=>/(^|\/)package\.json$/.test(f.path)&&/"build"\s*:/.test(f.content))

export async function tryChecks({files,checks,browser,signal}){
  if(!checks.length||needsBuild(files))return {}
  const site=await openSite({files,browser,signal,limit:150000})
  try{return await runChecks(site,checks)}finally{await site.close()}
}

const words={missing:()=>'the page has no element with this id at that moment',hidden:()=>'the element is hidden at that moment',off:()=>'the element is disabled or read-only at that moment',
  kind:t=>'nothing can be typed into a <'+t+'> element',options:t=>'its options are: '+t,stuck:()=>'the page stopped answering',withheld:()=>'what the page has there looks like a credential, so it is not repeated',error:t=>'the page reports a script error: '+t,text:t=>t?'it shows '+JSON.stringify(t):'it is empty'}
export const failed=result=>!!result?.sees
export const inWords=check=>check.page+' ('+check.about+'): '+describe(check)
// One failed check in words, for the employee who corrects it. The last steps say the most.
export function sentence(check,result){
  const steps=describe({steps:check.steps.slice(0,result.step)})
  return check.page+' ('+check.about+'): '+(steps.length>300?'… '+steps.slice(-300):steps)+', but '+(words[result.sees]??words.stuck)(result.text)
}
