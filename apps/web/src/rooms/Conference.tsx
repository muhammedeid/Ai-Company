import {Backdrop,Station} from '../employees/Studio'
import {PixelHead,photo} from '../employees/Photo'
import '../employees/studio.css'

export function Conference(){
  return <>
    <Backdrop/>
    <svg className="conference-table" viewBox="0 0 320 134" aria-hidden="true" shapeRendering="crispEdges">
      <path fill="#9f5247" opacity=".42" d="M22 116h276v7h-8v5H30v-5h-8z"/>
      <path fill="#583743" d="M38 111h15v14H38zM267 111h15v14h-15z"/>
      <path fill="#8a4740" d="M40 114h8v9h-8zM272 114h8v9h-8z"/>
      <path fill="#593441" d="M43 81h234v4h5v4h5v4h5v5h5v5h4v12h-5v4H24v-4h-5v-12h4v-5h5v-5h5v-4h5v-4h5Z"/>
      <path fill="#ac553f" d="M22 107h276v6h-5v3H27v-3h-5z"/>
      <path fill="#e18951" d="M24 109h272v3H24z"/>
      <path fill="#f6b675" d="M46 83h228v4h6v4h5v4h5v5h5v4h3v5H22v-5h3v-4h5v-5h5v-4h5v-4h6z"/>
      <path fill="#ffdf98" d="M22 105h276v4H22zM46 83h228v2H46z"/>
      <path fill="#d68b54" d="M44 101h27v1H44zM187 99h22v1h-22zM242 98h26v1h-26z"/>
      <path fill="#824246" d="M45 89h13v10H45zM58 91h4v6h-4z"/>
      <path fill="#fff0ca" d="M46 87h11v10H46zM57 89h4v6h-4z"/>
      <path fill="#704443" d="M48 88h7v2h-7z"/>
      <path fill="#197570" d="M255 90h18v11h-18z"/>
      <path fill="#fff6cd" d="M257 88h15v10h-15z"/>
      <path fill="#629895" d="M259 90h11v1h-11zM259 93h8v1h-8z"/>
    </svg>
  </>
}

export function Attendee({id,index}:{id:string;index:number}){
  const picture=photo(id)
  return <span className="sprite">
    <Station index={Math.max(index,0)} meeting portrait={!!picture}/>
    {picture&&<PixelHead value={picture}/>}
  </span>
}
