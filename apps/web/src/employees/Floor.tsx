import {useEffect, useState} from 'react'
import type {Translate} from '../dashboard/Projects'
import type {Profile,ProfileService} from './profiles'
import {ChatPanel} from './ChatPanel'
import {PixelHead,photo} from './Photo'
import {Backdrop,Station} from './Studio'
import './studio.css'

type Desk = {
  e:{id:string;role:string}
  p?:Profile
  current?:{id:string;title:string}
  index:number
  state:string
  label:string
  title:string
}
type Props = {
  first?:string
  visit?:(id:string)=>void
  desks:Desk[]
  t:Translate
  service?:ProfileService
  locked:boolean
  talk:(busy:boolean)=>void
  launch:(id:string,mode:'photo'|'edit')=>void
  models:Record<string,string>
}

export function Floor({first='',desks,t,service,locked,talk,models,launch,visit}:Props) {
  const [page, turn] = useState(()=>Math.max(0,Math.floor(desks.findIndex(d=>d.e.id===first)/6)))
  const [focus, setFocus] = useState(first)
  const total=Math.ceil(desks.length/6)
  const currentPage=Math.max(0,Math.min(page,total-1))
  const room=desks.slice(currentPage*6,currentPage*6+6)
  const picked=room.find(d=>d.e.id===focus)??room[0]
  // Opened from Home for one person: go straight to that chat.
  useEffect(()=>{if(first&&desks.some(d=>d.e.id===first))pick(first)},[])
  if (!picked) return null
  const person=picked.p
  function pick(id:string) {
    setFocus(id)
    if (window.matchMedia('(max-width: 1120px)').matches)
      requestAnimationFrame(()=>{
        const chat=document.getElementById('office-conversation')
        chat?.focus({preventScroll:true})
        chat?.scrollIntoView({block:'start'})
      })
  }
  return <div className="studio-layout">
    <div className="studio-room">
      <div className="studio-space">
        <Backdrop/>
        <div className="studio-desks">
          {room.map(({e,p,state,index,label,title})=>{
            const picture=photo(e.id)
            const name=p?.name??e.role
            return <button key={e.id} className={'station is-'+state} aria-pressed={picked.e.id===e.id}
              aria-controls="office-conversation" disabled={locked} title={name+' · '+title}
              data-testid={'floor-'+e.id} onClick={()=>pick(e.id)}>
              <span className="sprite">
                <Station index={index} portrait={!!picture}/>
                {picture&&<PixelHead value={picture}/>}
              </span>
              <span className="station-label">
                <bdi>{name}</bdi>
                <small className="presence">{label}</small>
              </span>
            </button>
          })}
        </div>
      </div>
      <div className="floor-controls">
        <button disabled={locked||currentPage===0} data-testid="floor-prev" onClick={()=>turn(currentPage-1)}>{t('السابق','Previous')}</button>
        <strong>{t('غرفة','Room')} <bdi dir="ltr">{currentPage+1} / {total}</bdi></strong>
        <button disabled={locked||currentPage+1>=total} data-testid="floor-next" onClick={()=>turn(currentPage+1)}>{t('التالي','Next')}</button>
      </div>
    </div>
    <section id="office-conversation" className="studio-chat" tabIndex={-1} aria-labelledby="active-name">
      <button className="return-desks" data-testid="return-desks" onClick={()=>{
        const desk=document.querySelector<HTMLButtonElement>('.station[aria-pressed=true]')
        desk?.focus({preventScroll:true})
        desk?.scrollIntoView({block:'center'})
      }} disabled={locked}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>
        {t('رجوع للمكاتب','Back to desks')}
      </button>
      <div className={'is-'+picked.state}>
        <header><h2 id="active-name" data-testid="floor-active" dir="auto">{person?.name??picked.e.role}</h2>
          <small className="presence">{picked.label}</small></header>
        <p>{picked.title}</p>
        {person&&<small className="model-line"><bdi>{person.route}</bdi> · <bdi>{person.modelId||models[person.route]||t('افتراضي','Default')}</bdi></small>}
      </div>
      {picked.current&&<p><bdi>{picked.current.id}</bdi> · <bdi>{picked.current.title}</bdi></p>}
      {person&&service&&<>
        <div className="desk-actions">
          <button data-testid="floor-edit" disabled={locked} onClick={()=>launch(person.id,'edit')}>{t('تعديل الملف','Edit profile')}</button>
          <button data-testid="floor-photo" disabled={locked} onClick={()=>launch(person.id,'photo')}>{t('الصورة','Photo')}</button>
        </div>
        {visit&&<button className="primary" disabled={locked} data-testid="floor-rooms" onClick={()=>visit(person.id)}>{t('تكليف أو متابعة مهمة','Assign or resume a task')}</button>}
        <ChatPanel key={person.id} person={person} service={service} t={t} busy={locked} wait={talk}/>
      </>}
    </section>
  </div>
}
