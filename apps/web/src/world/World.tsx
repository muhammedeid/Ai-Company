import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import type {Membership,Snapshot} from '../dashboard/client'
import type {Translate} from '../dashboard/Projects'
import type {Report} from '../home/summary.mjs'
import {photo} from '../employees/Photo'
import {role} from '../employees/Team'
import type {Stage,Zone} from './stage'
import {moments,place} from './plan.mjs'
import {delegated,nextStep} from '../next-step.mjs'
import {request} from '../step-copy'
import './world.css'

type Props={
  data:Snapshot;reports:Record<string,Report>;rooms:Membership[];off:string[];linked?:boolean;t:Translate;fallback:ReactNode
  visit:(owner:string,id?:string,manage?:boolean)=>void;meet:(id:string)=>void
  open:(place:'board'|'planner'|'settings')=>void
}
const PAUSE='office.display.motion'
const stored=()=>{try{return localStorage.getItem(PAUSE)}catch{return null}}
const paused=()=>stored()?stored()==='off':matchMedia('(prefers-reduced-motion: reduce)').matches

export default function World({data,reports,rooms,off,linked,t,visit,meet,open,fallback}:Props){
  const canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<Stage|undefined>(undefined)
  const tags=useRef(new Map<string,HTMLElement>())
  const previous=useRef(data.tasks)
  const [state,mark]=useState<'loading'|'ready'|'failed'>('loading')
  const [still,setStill]=useState(paused)
  const [picked,pick]=useState('')
  const [hovered,hover]=useState('')
  const [shot,look]=useState('')
  const placements=useMemo(()=>place({employees:data.employees,tasks:data.tasks,rooms,reports,off}),[data,rooms,reports,off])
  const people=Object.values(placements)
  const running=Object.values(reports).some(r=>['running','stopping'].includes(r.state))
  const waiting=data.tasks.filter(x=>x.status==='waiting'&&!delegated(reports[x.project],x.id))
  const name=(id:string)=>data.employees.find(e=>e.id===id)?.role??id
  const project=(id?:string)=>{const p=data.projects.find(x=>x.id===id);return p?.name||p?.id||''}
  const labels=[t('جديدة','To do'),t('شغالة','Doing'),t('مستنية','Waiting'),t('خلصت','Done')]
  const facts={labels,linked:!!linked,running,waiting:waiting.length,counts:{
    todo:data.tasks.filter(x=>x.status==='todo').length,doing:data.tasks.filter(x=>x.status==='doing').length,
    waiting:waiting.length,done:data.tasks.filter(x=>x.status==='done').length}}
  const latest=useRef({placements,facts})
  latest.current={placements,facts}
  const zones=useRef<Record<Zone,[number,number,number]>|undefined>(undefined)

  useEffect(()=>{
    let active=true
    const observer=new MutationObserver(()=>stage.current?.theme(document.documentElement.dataset.theme==='dark'))
    void import('./stage').then(module=>{
      if(!active||!canvas.current)return
      const s=new module.Stage(canvas.current,paused())
      canvas.current.addEventListener('webglcontextlost',()=>{
        if(!active)return
        stage.current?.end();stage.current=undefined
        mark('failed')
      })
      s.insist=stored()==='on'
      s.onSlow=()=>{s.pause(true);setStill(true)}
      stage.current=s;zones.current=module.zones
      s.staff(data.employees.map((e,index)=>({id:e.id,index,picture:photo(e.id)})))
      s.theme(document.documentElement.dataset.theme==='dark')
      s.update(latest.current.placements,latest.current.facts)
      s.onPick=id=>{pick(id==='owner'?'':id);if(id==='owner')look('owner');else if(id)look('')}
      s.onHover=hover
      s.onFrame=()=>{
        // Lower labels keep their place. Others move up until they are readable.
        const shown:{l:number;r:number;y:number}[]=[]
        const wide=canvas.current?.clientWidth??0,tall=canvas.current?.clientHeight??0
        const near=canvas.current?.parentElement?.dataset.close==='true'
        const rows=[...tags.current].map(([key,node])=>{
          const spot=zones.current?.[key as Zone]
          return {node,at:spot?s.screen(...spot):s.person(key)}
        }).sort((a,b)=>(b.at?.y??0)-(a.at?.y??0))
        for(const {node,at} of rows){
          // A label belongs to something in view.
          const inside=!!at&&at.x>0&&at.x<wide&&at.y>0&&at.y<tall
          node.style.visibility=inside?'visible':'hidden'
          if(!at||!inside)continue
          let y=at.y
          const half=node.offsetWidth/2,h=node.offsetHeight+5
          const x=Math.max(half+4,Math.min(wide-half-4,at.x))
          if(near||node.matches('.world-place,[data-mode=live],[data-mode=review],[data-mode=work],[data-show=true]')){
            for(let n=0;n<6;n++){
              const hit=shown.find(o=>x+half>o.l&&x-half<o.r&&Math.abs(o.y-y)<h)
              if(!hit)break
              y=hit.y-h
            }
            // Keep whole labels only. A place or a chosen person always stays.
            if(y<h+2){
              if(!node.matches('.world-place,[data-show=true]')){node.style.visibility='hidden';continue}
              y=h+2
            }
            shown.push({l:x-half-3,r:x+half+3,y})
          }
          node.style.transform=`translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
        }
      }
      observer.observe(document.documentElement,{attributeFilter:['data-theme']})
      mark('ready')
    }).catch(error=>{console.warn('Office view unavailable:',error instanceof Error?error.message:'unknown');if(active)mark('failed')})
    return ()=>{active=false;observer.disconnect();stage.current?.end();stage.current=undefined}
  },[])
  useEffect(()=>{
    const s=stage.current
    if(!s)return
    s.update(placements,facts)
    s.celebrate(moments(previous.current,data.tasks))
    previous.current=data.tasks
  },[placements,running,linked,t])
  useEffect(()=>{stage.current?.hover(hovered)},[hovered])
  useEffect(()=>{if(picked)stage.current?.select(picked)},[picked,state])
  useEffect(()=>{if(!picked)stage.current?.show(shot)},[picked,shot,state])
  function toggle(){
    const next=!still
    setStill(next)
    if(stage.current){stage.current.insist=!next;stage.current.pause(next)}
    try{localStorage.setItem(PAUSE,next?'off':'on')}catch{/* Optional preference. */}
  }
  function close(){
    if(!picked)return
    tags.current.get(picked)?.focus()
    pick('')
  }
  const tag=(key:string)=>(node:HTMLElement|null)=>{if(node)tags.current.set(key,node);else tags.current.delete(key)}
  if(state==='failed')return <>{fallback}</>

  const person=placements[picked]
  const task=data.tasks.find(x=>x.id===person?.task)
  // Tell the owner what is needed, not only that something waits.
  const needs=(taskId?:string)=>{
    const row=data.tasks.find(x=>x.id===taskId)
    const report=row&&reports[row.project]
    return request(t,report&&nextStep(row.project,data.tasks,{...report,occupied:false},row.id)?.action,row?.reason)
  }
  const says=(id:string)=>{
    const p=placements[id]
    if(!p)return ''
    return {
      live:t('شغل جاري دلوقتي','Working right now'),
      review:t('مراجعة شغل ','Reviewing the work of ')+name(p.partner??''),
      meeting:t('في غرفة المهمة مع الفريق','In the task room with the team'),
      work:t('معاه مهمة مفتوحة','Has an open task'),
      owner:p.mode==='owner'?needs(p.task).state:'',
      free:t('متاح لمهمة جديدة','Free for a new task'),off:t('موقوف','Suspended')
    }[p.mode]
  }
  const meetings=[0,1].map(i=>people.find(p=>p.mode==='meeting'&&p.table===i))
  const views=[['',t('كل المكتب','Whole office')],['owner',t('مكتبك','Your office')],['meetings',t('الاجتماعات','Meetings')],['team',t('مكاتب الفريق','Team desks')],['lounge',t('الاستراحة','Lounge')]] as const
  const active=people.filter(p=>['live','review'].includes(p.mode)).length
  return <section className="world" data-testid="world" data-state={state} aria-label={t('المكتب الحي','Living office')}>
    <div className="world-stage" data-close={!!(picked||shot)} onKeyDown={e=>{if(e.key==='Escape'){close();look('')}}}>
      <canvas ref={canvas} data-testid="world-canvas" tabIndex={0} role="img"
        aria-label={t('نموذج للمكتب والموظفين. الأسهم بتلف المنظر.','Model of the office and its people. Arrow keys turn the view.')}
        onKeyDown={e=>{
          const turn={ArrowLeft:[-.14,0],ArrowRight:[.14,0],ArrowUp:[0,-.08],ArrowDown:[0,.08]}[e.key]
          if(turn){e.preventDefault();stage.current?.turn(turn[0]!,turn[1])}
        }}/>
      {state==='loading'&&<p className="world-loading" role="status">{t('بنفتح المكتب…','Opening the office…')}</p>}
      {state==='ready'&&<div className="world-tags">
        <button ref={tag('owner')} className="world-place" data-alert={waiting.length>0} data-testid="world-owner" onClick={()=>{pick('');look('owner')}}>
          {t('مكتبك','Your office')}{waiting.length>0&&<b>{waiting.length}</b>}</button>
        <button ref={tag('board')} className="world-place" data-testid="world-board" onClick={()=>open('board')}>{t('لوحة المهام','Task board')}</button>
        <button ref={tag('servers')} className="world-place" data-testid="world-servers" data-off={linked===false} onClick={()=>open('settings')}>
          <i/>{linked===false?t('وصّل AI','Connect AI'):t('الـ AI متصل','AI connected')}</button>
        <button ref={tag('door')} className="world-place" data-testid="world-door" onClick={()=>open('planner')}>+ {t('مشروع','Project')}</button>
        {meetings.map((p,i)=>p&&<button key={i} ref={tag(i?'roomB':'roomA')} className="world-place" data-testid={'world-room-'+i}
          onClick={()=>{const x=data.tasks.find(r=>r.id===p.task);if(x)visit(x.owner,x.id)}}>{t('اجتماع','Meeting')} · <bdi>{project(p.project)}</bdi></button>)}
        {people.filter(p=>p.mode!=='off').map(p=><button key={p.id} ref={tag(p.id)} className="world-tag" data-mode={p.mode} data-testid={'world-'+p.id}
          data-show={hovered===p.id||picked===p.id} aria-pressed={picked===p.id} title={says(p.id)}
          onPointerEnter={()=>hover(p.id)} onPointerLeave={()=>hover('')} onClick={()=>{look('');pick(picked===p.id?'':p.id)}}>
          <i/><bdi>{name(p.id)}</bdi><span className="world-hidden"> · {says(p.id)}</span></button>)}
      </div>}
      <div className="world-tools" role="group" aria-label={t('التحكم في المنظر','View controls')}>
        <button aria-label={t('قرّب','Zoom in')} data-testid="world-in" onClick={()=>stage.current?.zoom(.72)}><Glyph d="M12 5v14M5 12h14"/></button>
        <button aria-label={t('بعّد','Zoom out')} data-testid="world-out" onClick={()=>{if(!stage.current?.zoom(1.4)){pick('');look('')}}}><Glyph d="M5 12h14"/></button>
        <button aria-label={still?t('شغّل الحركة','Play motion'):t('وقف الحركة','Pause motion')} aria-pressed={still} data-testid="world-motion" onClick={toggle}>
          <Glyph d={still?'M8 5l11 7-11 7z':'M8 5v14M16 5v14'}/></button>
      </div>
      {person&&<div className="world-card" data-testid="world-card" role="region" aria-label={name(person.id)}>
        <header><div><h2><bdi>{name(person.id)}</bdi></h2><small>{role(person.id,t)}</small></div>
          <button aria-label={t('إغلاق','Close')} data-testid="world-close" onClick={close}><Glyph d="M6 6l12 12M18 6L6 18"/></button></header>
        <p data-mode={person.mode}><i/>{says(person.id)}</p>
        {task&&<p className="world-task"><small><bdi>{task.id}</bdi> · <bdi>{project(task.project)}</bdi></small><bdi>{task.title}</bdi></p>}
        {person.mode==='owner'&&<p className="world-ask" data-testid="world-ask">{needs(task?.id).ask}</p>}
        <div><button className="primary" data-testid="world-open" onClick={()=>visit(task?.owner??person.id,task?.id,person.mode==='owner'||person.mode==='live'||person.mode==='review')}>
          {task?person.mode==='owner'?needs(task.id).button:t('افتح المهمة','Open the task'):t('كلّف بمهمة','Assign a task')}</button>
          <button data-testid="world-chat" onClick={()=>meet(person.id)}>{t('محادثة','Chat')}</button></div>
      </div>}
    </div>
    <div className="world-bar">
      <div role="group" aria-label={t('أماكن المكتب','Office places')}>{views.map(([id,label])=><button key={id} aria-pressed={!picked&&shot===id} data-testid={'world-view-'+(id||'all')}
        onClick={()=>{pick('');look(id);stage.current?.show(id)}}>{label}</button>)}</div>
      <p role="status" data-testid="world-status">
        {active>0&&<span data-mode="live"><i/>{t('شغال دلوقتي','Working now')} {active}</span>}
        <span data-mode="work"><i/>{t('مهام مفتوحة','Open tasks')} {facts.counts.doing}</span>
        <span data-mode="owner"><i/>{t('مستني قرارك','Needs you')} {waiting.length}</span></p>
    </div>
  </section>
}
function Glyph({d}:{d:string}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>
}
