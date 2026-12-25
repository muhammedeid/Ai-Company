import {createHash} from 'node:crypto'
import {tested} from './reviews.mjs'
import {rowRule} from './workshop-rules.mjs'
import {clean,ensure} from './artifacts.mjs'

// Acceptance checks are data that a tester writes: type, click, and what the page must show.
// The build runs them in a real browser. They never contain code or addresses.
const most=12,steps=12
const actions=['type','click','shows','lacks']
const page=/\.html?$/i
const testers=(task,tasks)=>tasks.filter(x=>x.owner==='qa-engineer'&&tested(x,tasks).includes(task.id))

export const pageRule='When you build a page, give every input, button, result and message its own id, and keep existing ids in later revisions.'+rowRule
export const checkRule='Also add "checks", up to '+most+' acceptance checks that a browser runs on the delivered page in every build: '+
  '[{"task":"ID of the task that made the page","page":"path of its HTML file","about":"what is proven, in the language of the task title","steps":[{"do":"type","id":"amount","text":"12"},{"do":"click","id":"save"},{"do":"shows","id":"total","text":"12"},{"do":"lacks","id":"total","text":"NaN"}]}]. '+
  'Use only these four actions and only ids that exist in the delivered files, without #. Cover every criterion that has a definite result, including wrong and empty input. When an element has no id, or one that changes, leave that check out and name the criterion in the report. '+
  'Take each expected text from the criteria or the brief, never from what the code produces, and keep it to the shortest text that proves the point. '+
  'Every check starts on a freshly loaded page and ends with shows or lacks. A lacks step needs an element that exists, hidden or not. The page runs alone, without a server or internet. Leave out what needs a person. A number that keeps moving, such as a speed or a clock, has no definite value: check the state around it instead, such as a paused or restarted game. The checks do not count toward the length limit. '

// Only a delivered HTML page can be checked this way.
export const checkable=sources=>sources.some(s=>s.files.some(f=>page.test(f.path)))

const named=(source,id)=>typeof id==='string'&&/^[A-Za-z][\w:.-]{0,63}$/.test(id)&&source.files.some(f=>RegExp('(?<![\\w-])'+id.replace(/\./g,'\\.')+'(?![\\w-])').test(f.text))
// Whether a recorded check still fits what is delivered now. One about a page or an id that is gone says nothing.
export const fits=({task,page,steps},sources)=>sources.some(s=>s.task===task&&s.files.some(f=>f.path===page)&&steps.every(step=>named(s,step.id)))

const line=(value,max)=>String(value).replace(/\s+/gu,' ').trim().slice(0,max).replace(/[\uD800-\uDBFF]$/u,'')

// A check that names an unknown page or id would only test itself, so it is dropped.
// The reviewer sees the remaining list and asks for changes when a criterion is not covered.
export function checkList(value,sources,sensitive){
  if(!Array.isArray(value))return []
  const list=[]
  for(const row of value.slice(0,most*2)){
    const source=sources.find(s=>s.task===row?.task)??(sources.length===1?sources[0]:undefined)
    const pages=source?.files.filter(f=>page.test(f.path)).map(f=>f.path)??[]
    const target=pages.includes(row?.page)?row.page:pages.length===1?pages[0]:''
    if(!target||!Array.isArray(row.steps)||!row.steps.length||row.steps.length>steps)continue
    const plan=row.steps.map(s=>{
      const text=['string','number'].includes(typeof s?.text)?line(s.text,200):''
      if(!actions.includes(s?.do)||!named(source,s.id)||['shows','lacks'].includes(s.do)&&!text)return null
      return {do:s.do,id:s.id,...(s.do==='click'?{}:{text})}
    })
    if(plan.includes(null)||!['shows','lacks'].includes(plan.at(-1).do))continue
    const about=line(typeof row.about==='string'?row.about:'',160)||describe({steps:plan})
    ensure(clean(about,sensitive)&&plan.every(s=>clean(s.text??'',sensitive)),'unsafe')
    const check={task:source.task,page:target,about,steps:plan}
    if(!list.some(c=>JSON.stringify([c.page,c.steps])===JSON.stringify([target,plan])))list.push(check)
    if(list.length===most)break
  }
  return list
}

// Tasks whose page is still delivered, but whose recorded checks are all gone from the new list.
export const dropped=(before,after,sources)=>[...new Set((before??[]).map(c=>c.task))]
  .filter(id=>!after.some(c=>c.task===id)&&sources.some(s=>s.task===id&&s.files.some(f=>page.test(f.path))))

export const describe=({steps})=>steps.map(s=>s.do==='type'?'type '+JSON.stringify(s.text)+' into #'+s.id:s.do==='click'?'click #'+s.id:
  '#'+s.id+(s.do==='shows'?' must show ':' must not show ')+JSON.stringify(s.text)).join(', then ')

// The checks that apply to one delivery now: current, independently approved, with no open defect.
export function wanted(task,tasks,items,known={}){
  return testers(task,tasks).flatMap(x=>{
    const item=items.get(x.id)
    if(!item?.checks?.length||item.defects?.length||known[item.folder]||unsettled(x,item))return []
    return own(task,item)
  }).slice(0,most)
}
const unsettled=(x,item)=>item.stale||x.status!=='done'&&(item.votes.some(v=>v.verdict==='changes')||item.required.some(role=>!item.votes.some(v=>v.role===role)))
// A tester's report that is being corrected may replace the checks that just failed.
export const retesting=(task,tasks,items)=>testers(task,tasks).some(x=>items.has(x.id)&&unsettled(x,items.get(x.id)))
const own=(task,item)=>item?.checks?.filter(c=>c.task===task.id).map(({page,about,steps})=>({page,about,steps}))??[]
// Every check that testers currently list for this page, whether or not it may run now.
export const recorded=(task,tasks,items)=>testers(task,tasks).flatMap(x=>own(task,items.get(x.id))).slice(0,most)
export const openDefects=(task,tasks,items,known={})=>testers(task,tasks).some(x=>x.status!=='done'&&items.get(x.id)?.defects?.length&&!known[items.get(x.id).folder])

export const checksKey=list=>list?.length?createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0,32):''
export const checksFile=list=>JSON.stringify(list??[],null,2)+'\n'

// The build log names only numbers. The words come from the approved checks, never from the log.
const failures=(list,numbers)=>numbers.filter(n=>list?.[n-1]).map(n=>'Check '+n+' on '+list[n-1].page+' ('+list[n-1].about+'): '+describe(list[n-1])+'.').join(' ')
export const explain=(list,numbers)=>('The browser ran the acceptance checks and these failed. Correct the page so that each one passes, and keep its ids. '+failures(list,numbers)).slice(0,2400)
// Each tester reads only the failed checks that they wrote.
export function corrections(task,tasks,items,numbers){
  const list=items.get(task.id)?.tests??[],same=c=>JSON.stringify([c.page,c.about,c.steps])
  return testers(task,tasks).flatMap(x=>{
    const mine=own(task,items.get(x.id)).map(same),failed=numbers.filter(n=>list[n-1]&&mine.includes(same(list[n-1])))
    return failed.length?[{tester:x.id,finding:('The owner says that these browser checks are wrong. Compare each with the brief and the criteria. Correct a wrong expectation, id or step, remove a check that no criterion asks for, and keep the others. '+failures(list,failed)).slice(0,2400)}]:[]
  })
}
