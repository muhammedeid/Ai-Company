import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {brief} from './harness-bench.mjs'

// One prompt per task, the same text for every agent. All data is synthetic.
const sample=`1  const express = require('express')
2  const app = express()
3  app.use(express.json())
4  const orders = new Map()
5  const ADMIN = 'demo-admin-value'
6  app.get('/orders/:id', (req, res) => {
7    const order = orders.get(req.params.id)
8    res.json({ id: order.id, total: order.total })
9  })
10 app.post('/orders', (req, res) => {
11   const { id, price, count } = req.body
12   const total = price + count
13   orders.set(id, { id, total, owner: req.body.owner })
14   res.status(200).json({ id, total })
15 })
16 app.delete('/orders/:id', (req, res) => {
17   orders.delete(req.params.id)
18   res.status(204).end()
19 })
20 app.get('/search', (req, res) => {
21   res.send('<h1>Results for ' + req.query.q + '</h1>')
22 })
23 app.get('/page', (req, res) => {
24   const list = [...orders.values()]
25   const start = Number(req.query.page || 0) * 10
26   res.json(list.slice(start, start + 9))
27 })
28 app.listen(3000)`
export const defects=[
  {id:'missing order crashes the request',lines:[7,8]},
  {id:'total adds instead of multiplying',lines:[12]},
  {id:'anyone can delete an order',lines:[16,17]},
  {id:'search text is returned as HTML',lines:[21]},
  {id:'a page returns nine rows instead of ten',lines:[26]}
]
export const tasks={
  code:brief+'\nReturn only the complete JavaScript source as plain text. Do not use Markdown or tools.',
  page:[
    'اعمل صفحة HTML واحدة لحجز موعد في عيادة وهمية. من غير أي مكتبات أو ملفات خارجية.',
    'الصفحة عربي واتجاهها من اليمين للشمال.',
    'الحقول: الاسم، رقم الموبايل، التاريخ. كل حقل له عنوان ظاهر، والمعرفات: name و phone و date.',
    'زرار الحجز معرفه book. رسالة الخطأ في عنصر معرفه error وليه role="alert".',
    'الاسم مطلوب. الموبايل 11 رقم ويبدأ بـ 01. التاريخ مينفعش يكون فات.',
    'لو البيانات سليمة ضيف الحجز لقائمة معرفها list، وفضّي الحقول، وامسح رسالة الخطأ.',
    'اعرض أي نص كتبه المستخدم كنص عادي، مش HTML. الصفحة لازم تشتغل على عرض 360 بكسل.',
    'رجّع كود الصفحة كامل بس، من غير Markdown ومن غير شرح.'
  ].join('\n'),
  review:[
    'Review this synthetic order service. Requirements: a missing order returns 404, total is price times count,',
    'only the admin may delete, search text is shown safely, and each page has ten rows.',
    'Report only defects that break these requirements. Do not suggest style changes.',
    'Return only a JSON array such as [{"line":3,"problem":"short reason"}], one entry per defect, using the printed line numbers.',
    sample
  ].join('\n')
}
export const agents={claude:'sonnet',antigravity:'agy:gemini-4-hydrogen-medium'}

export function gradeReview(text){
  const body=text.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')
  const rows=JSON.parse(body)
  if(!Array.isArray(rows)||rows.length>30||rows.some(r=>!Number.isSafeInteger(r?.line)))throw Error('Invalid review reply')
  const found=defects.filter(d=>rows.some(r=>d.lines.includes(r.line)))
  // A second remark on the same defect is not a false alarm.
  const extra=rows.filter(r=>!defects.some(d=>d.lines.includes(r.line)))
  return {found:found.length,total:defects.length,missed:defects.filter(d=>!found.includes(d)).map(d=>d.id),falseAlarms:extra.map(r=>({line:r.line,problem:String(r.problem??'').slice(0,200)}))}
}

async function adapter(agent){
  if(agent==='claude'){
    const api=await import('../apps/api/src/claude.mjs')
    api.enableClaude()
    return {ready:async()=>await api.checkClaudeLogin()==='signed-in',send:prompt=>api.completeClaude({modelId:'sonnet',prompt,consent:true})}
  }
  process.env.AI_COMPANY_ENABLE_AGY='1'
  process.env.AI_COMPANY_AGY_MODEL='gemini-4-hydrogen-medium'
  const api=await import('../apps/api/src/antigravity.mjs')
  return {ready:async()=>await api.checkAgy()==='signed-in',send:prompt=>api.completeAgy({provider:agents.antigravity,prompt,consent:true})}
}

// One request for one agent and one task. The marker survives a failure, so a
// second request needs a deliberate decision by the owner.
export async function capture(agent,task,folder,make=adapter){
  if(!Object.hasOwn(agents,agent)||!Object.hasOwn(tasks,task))throw Error('Unknown agent or task')
  mkdirSync(folder,{recursive:true})
  const file=join(folder,agent+'-'+task+'.json')
  if(existsSync(file))throw Error('Already attempted. No retry.')
  const api=await make(agent)
  if(!await api.ready())throw Error('Login required')
  const base={agent,model:agents[agent],task,prompt:createHash('sha256').update(tasks[task]).digest('hex'),at:new Date().toISOString()}
  writeFileSync(file,JSON.stringify({...base,state:'sent'}),{flag:'wx',mode:0o600})
  const start=performance.now()
  const reply=await api.send(tasks[task])
  const result={...base,state:'answered',ms:Math.round(performance.now()-start),reply}
  writeFileSync(file,JSON.stringify(result),{mode:0o600})
  return result
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,agent,task]=process.argv.slice(2)
  const folder=fileURLToPath(new URL('../.local/compare-agents-v1/',import.meta.url))
  try{
    if(!mode){
      for(const [id,text] of Object.entries(tasks))console.log('== '+id+'\n'+text+'\n')
      console.log('Preview only. '+Object.keys(tasks).length*Object.keys(agents).length+' requests for '+Object.keys(agents).join(' and ')+'.')
    }else if(mode==='--send'&&process.argv.length===5){
      const r=await capture(agent,task,folder)
      console.log(agent,task,r.ms+' ms',r.reply.length+' characters saved')
    }else if(mode==='--grade-review'&&agent){
      console.log(agent,gradeReview(JSON.parse(readFileSync(join(folder,agent+'-review.json'),'utf8')).reply))
    }else throw Error('Use no option, --send AGENT TASK or --grade-review AGENT')
  }catch(error){console.error('Stopped: '+error.message);process.exitCode=1}
}
