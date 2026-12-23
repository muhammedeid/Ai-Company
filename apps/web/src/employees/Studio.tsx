function Plant() {
  return <>
    <path fill="#366752" d="M8 24V13H4V9H1V4H6V7H9V0H14V10H17V6H22V13H19V16H15V24Z"/>
    <path fill="#79a858" d="M2 5H5V8H8V11H6V9H2ZM10 1H13V11H10ZM16 11H19V7H21V12H18V15H16Z"/>
    <path fill="#713e40" d="M3 20H20V25H18V32H5V25H3Z"/>
    <path fill="#eb935a" d="M4 21H19V24H4ZM6 25H15V31H6Z"/>
    <path fill="#ffd588" d="M5 21H9V24H5Z"/>
  </>
}

function WindowView() {
  return <>
    <rect width="84" height="47" fill="#965442"/>
    <path fill="#fff8d1" d="M2 2H82V46H2Z"/>
    <path className="studio-sky" fill="#98d9ea" d="M4 4H80V43H4Z"/>
    <path fill="#fff6d6" d="M9 15h6v-4h8v2h4v3h4v2H9Zm43-3h5V8h8v3h5v3H52Z"/>
    <path fill="#83adbf" d="M4 43V30h7V19h12v10h4V24h10v10h7V21h9v8h9V17h10v11h8v15Z"/>
    <path fill="#517f9b" d="M4 43V33h15v-7h12v12h24V27h13v6h12v10Z"/>
    {[6,12,21,26,56,62,72].map(x=><path key={x} transform={'translate('+x+' 35)'} fill="#ffd386" d="M0 0h3v3H0ZM0 5h3v2H0Z"/>)}
    <path fill="#fff9d9" d="M40 3h4v41h-4zM3 21h78v3H3ZM-3 45H87V48H-3Z"/>
    <path fill="#965442" d="M-3 48H87V50H-3Z"/>
    <path fill="#fff" opacity=".28" d="M6 4h14L4 20V6ZM51 4h10L45 20V10Z"/>
  </>
}

function Shelf() {
  return <>
    <path fill="#603741" d="M152 6h16v3h4v4h3v14h-3v4h-4v3h-16v-3h-4v-4h-3V13h3V9h4z"/>
    <path fill="#fff0c3" d="M153 9h14v3h3v3h2v11h-3v3h-3v2h-12v-2h-3v-3h-3V15h2v-3h3z"/>
    <path fill="#502e3c" d="M159 13h2v7h6v2h-8Z"/>
    <path fill="#764349" d="M128 47h64v18h-64z"/>
    <path fill="#bb7250" d="M126 45h68v4h-68zM131 51h28v12h-28zM161 51h28v12h-28z"/>
    <path fill="#ffc573" d="M140 53h9v2h-9zM170 53h9v2h-9z"/>
    <path fill="#367878" d="M133 34h4v11h-4zM143 36h4v9h-4z"/>
    <path fill="#d85b49" d="M138 31h4v14h-4zM147 36h4l3 9h-4z"/>
    <g transform="translate(173 24) scale(.66)"><Plant/></g>
  </>
}

// The compact wall is for narrow panels: one whole window beside the clock and shelf.
export function Backdrop({compact=false}:{compact?:boolean}) {
  return <svg aria-hidden="true" className={compact?'studio-wall is-compact':'studio-wall'} viewBox={compact?'0 0 176 72':'0 0 320 72'} shapeRendering="crispEdges">
    <path fill="#f4d6a2" d="M0 0h320v72H0z"/>
    <path fill="#e9c18e" d="M0 0h320v6H0zM0 54h320v9H0Z"/>
    <path fill="#965442" d="M0 62h320v10H0z"/>
    <path fill="#ca8050" d="M0 64h320v4H0z"/>
    {compact?<>
      <g transform="translate(8 8)"><WindowView/></g>
      <g transform="translate(-25 0)"><Shelf/></g>
    </>:<>
      <g transform="translate(32 8)"><WindowView/></g>
      <g transform="translate(204 8)"><WindowView/></g>
      <g transform="translate(7 34)"><Plant/></g>
      <g transform="translate(291 34)"><Plant/></g>
      <g className="studio-shelf"><Shelf/></g>
    </>}
  </svg>
}

const styles = [
  'M-13 2V-8H-9V-12H8V-9H12V3H9V-3H4V-6H0V-3H-6V0H-9V2Z',
  'M-12 1V-8H-10V-12H-6V-15H6V-12H11V-9H13V2H9V-5H6V-3H-5V-6H-9V1Z',
  'M-13 5V-9H-9V-12H-4V-16H5V-13H8V-10H12V5H9V-3H2V-6H-2V-3H-9V5Z',
  'M-12 0V-7H-9V-11H1V-14H9V-10H12V0H9V-6H5V-3H-5V-5H-9V0Z'
]

// With a portrait the drawn head is left out, so no hair or ears show around the picture.
export function Station({index:i,meeting=false,portrait=false}:{index:number;meeting?:boolean;portrait?:boolean}) {
  const skin=['#ffc597','#b56644','#ec9862','#834531','#eed0ab'][i%5]
  const hair=['#402846','#592839','#893f2c','#332a38','#605e76','#492728'][i%6]
  const outfit=['#16857a','#6654a6','#ba5347','#3277b5','#d3952d','#567544','#ba4774'][i%7]
  return <svg aria-hidden="true" viewBox={meeting?'12 0 64 56':'0 0 88 72'} shapeRendering="crispEdges" className={'pixel-person anim-'+i%3}>
    {!meeting&&<path fill="#733f3a" opacity=".23" d="M7 57h74v6h-4v4H11v-4H7z"/>}
    <path fill="#463549" d="M26 23h36v27H26z"/>
    <path fill="#666785" d="M28 25h32v22H28z"/>
    {!portrait&&<g className="pixel-head">
      <g transform="translate(44 20)">
        {i%4===2&&<path fill={hair} d="M-15-4h30v19h-30ZM-9-17h7v7h-7Z"/>}
        <path fill={skin} d="M-10-8H10V1H13V6H10V9H7V12H-7V9H-10V6H-13V1H-10Z"/>
        <path fill={hair} d={styles[i%4]}/>
        <path fill="#fff" opacity=".19" d="M-7-10H2V-8H-7Z"/>
        <path className="pixel-eyes" fill="#352736" d="M-6 0h2v4h-2zM4 0h2v4H4z"/>
        <path fill="#aa4d45" d="M-2 7h4v1h-4z"/>
        {i%3===0&&<path stroke="#332842" strokeWidth="1" fill="none" d="M-9-1h7v6h-7ZM2-1h7v6H2ZM-2 1h4"/>}
        {i%3===1&&<path fill="#203c58" d="M-14 0v-9h3v-4h5v-2H6v2h5v4h3v9h-2v-8H9v-3H-9v3h-3v8ZM-15 0h4v7h-4ZM11 0h4v7h-4Z"/>}
        {i%4===3&&<path fill={hair} d="M-10 5h3v3h4v2h6V8h4V5h3v5H7v3H-7v-3h-3Z"/>}
      </g>
    </g>}
    <path fill={outfit} d="M30 34h6v-3h16v3h6v12H30Z"/>
    <path fill="#f9dec0" d="M39 31h10v3h-3v2h-4v-2h-3Z"/>
    {meeting?<path fill="#f6b675" d="M26 42h36v9H26z"/>:<>
    <path fill="#613943" d="M9 42h70v16h-4v7h-5v-7H18v7h-5v-7H9Z"/>
    <path fill="#ca7648" d="M11 44h66v12H11Z"/>
    <path fill="#f5ad6a" d="M11 44h66v9H11Z"/>
    <path fill="#ffdc96" d="M11 44h66v2H11ZM14 50h11v1H14ZM61 49h7v1h-7Z"/>
    </>}
    <path className="typing" fill={skin} d="M29 42h7v5h-7zM52 42h7v5h-7z"/>
    <path fill="#24334c" d="M33 36h22v13h3v2H30v-2h3Z"/>
    <path fill="#526680" d="M34 37h20v11H34Z"/>
    <path fill="#95e3d6" d="M43 41h3v3h-3Z"/>
    {!meeting&&<>
    {i%2?<g transform="translate(13 31) scale(.55)"><Plant/></g>:
      <path fill="#fff5cc" d="M15 39h9v9h-9zM24 41h3v5h-3z"/>}
    {i%3===0?<path fill="#d4544e" d="M64 37h8v10h-8zM72 39h3v6h-3z"/>:
      <><path fill="#29676d" d="M62 44h12v4H62Z"/><path fill="#fff9c6" d="M64 41h10v3H64Z"/></>}
    </>}
  </svg>
}
