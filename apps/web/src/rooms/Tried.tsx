import type {Translate} from '../dashboard/Projects'
import {deeds,finding,met,things,type Check,type Tried} from './findings.mjs'
import './tried.css'

type Delivery={id:string;files:string[];tried?:Tried;notes?:string[];proof?:Check[]}
const isPage=(name:string)=>/\.html?$/i.test(name)

// Whether the Office itself has run something of this version.
export const wasTried=(item?:Delivery)=>!!item&&(!!item.tried?.desktop||!!item.proof?.some(c=>c.ran!==undefined))
// Older versions were only opened and photographed, and a note says on which screen.
const opened=(item:Delivery)=>wasTried(item)||!!item.notes?.some(line=>/ \((desktop|phone)\): /.test(line))

// The first question of a decision: does it work? Open points come before the list of what was done.
// `failed` counts what failed on GitHub. That answer replaces the acceptance tests of this computer.
export function TriedSummary({item,t,asking=false,failed}:{item:Delivery;t:Translate;asking?:boolean;failed?:number|undefined}){
  const pages=item.files.filter(isPage),notes=(item.notes??[]).map(line=>finding(line,t,pages.length>1)),failing=failed??(item.proof??[]).filter(c=>c.ran===false).length
  // A trial that broke off proves nothing about the rest of the page.
  const {done,unsure}=deeds(failed===undefined?item:{...item,proof:[]},t),open=notes.length+failing,part=!!item.tried?.cut
  if(!wasTried(item)&&!notes.length)return asking&&pages.length>0?<p className="tried" data-testid={'tried-'+item.id} data-state="none"><b>{t('المكتب ما جرّبش الصفحة دي بنفسه.','The Office did not try this page itself.')}</b> {t('افتحها واستخدمها قبل ما تعتمدها.','Open it and use it before you accept.')}</p>:null
  const list=(rows:string[])=><ul>{rows.map((text,i)=><li key={i}>{text}</li>)}</ul>
  return <div className="tried" data-testid={'tried-'+item.id} data-state={open?'open':part?'none':'clear'}>
    <p><b>{open?(opened(item)?t('المكتب جرّبها على جهازك، ولسه فيها ','The Office tried it on this computer. Still open: '):t('قبل ما تقرر، لسه فيها ','Before you decide, still open: '))+things(t,open):part?t('المكتب جرّب جزء منها بس على جهازك، وما ظهرش عطل في الجزء ده','The Office tried only a part of it on this computer and met no fault there'):t('المكتب جرّبها على جهازك، وما ظهرش فيها عطل','The Office tried it on this computer and met no fault')}</b></p>
    {notes.length>0&&<div data-testid={'notes-'+item.id}>{list(notes.slice(0,4))}{notes.length>4&&<details><summary>{t('باقي الملاحظات','The other points')} ({notes.length-4})</summary>{list(notes.slice(4))}</details>}</div>}
    {failing>0&&<p>{failed===undefined?t('اختبارات قبول فشلت: ','Acceptance tests that failed: '):t('اختبارات قبول فشلت على GitHub: ','Acceptance tests that failed on GitHub: ')}{failing}{t('. تفاصيلها تحت.','. See them below.')}</p>}
    {done.length>0&&<details><summary>{t('اتجرّب إيه؟','What was tried?')}</summary>{list(done)}</details>}
    {asking&&pages.length>0&&<small>{t('محتاج عينك: ','Needs your eye: ')}{[...unsure,t('شكل الصفحة وصحة الكلام','how the page looks and whether its words are right')].join(t('، ',', '))}.</small>}
  </div>
}

// The acceptance tests of a page, in the tester's words. A result of the build on GitHub counts more than one of this computer.
export function Checks({id,list,built,failed=[],open=false,t}:{id:string;list:Check[];built?:'passed'|'failed'|undefined;failed?:number[];open?:boolean;t:Translate}){
  const steps=(check:Check)=>check.steps.map((s,i)=>{
    const text=<>{t('«','“')}<bdi>{s.text}</bdi>{t('»','”')}</>,place=<bdi>{s.id}</bdi>
    return <span key={i} data-stop={!built&&check.ran===false&&check.step===i+1}>{i>0&&t('، ',', ')}{s.do==='type'?s.text?<>{t('اكتب','type')} {text} {t('في','in')} {place}</>:<>{t('فضّي','clear')} {place}</>:
      s.do==='click'?<>{t('دوس','click')} {place}</>:<>{s.do==='shows'?t('لازم يظهر','must show'):t('مينفعش يظهر','must not show')} {text} {t('في','in')} {place}</>}</span>
  })
  const result=(check:Check,i:number)=>built?built==='passed'?true:failed.includes(i+1)?false:undefined:check.ran
  const bad=list.some((check,i)=>result(check,i)===false)
  return <details className="mandate-tests" data-testid={'tests-'+id} open={open||bad}><summary>{t('اختبارات القبول','Acceptance tests')} ({list.length})</summary>
    <ol>{list.map((check,i)=>{
      const good=result(check,i),where=built?t('على GitHub','on GitHub'):t('على جهازك','on this computer')
      return <li key={i} data-failed={good===false}><span dir="auto">{check.about}</span>{good!==undefined&&<b> · {good?t('نجح','passed'):t('فشل','failed')} {where}</b>}<small>{steps(check)}</small>
        {!built&&good===false&&<small className="tried-met">{met(check,t)}</small>}</li>})}</ol></details>
}
