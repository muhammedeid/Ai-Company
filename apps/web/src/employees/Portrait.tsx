const roles = ['frontend-developer','backend-developer','cto','qa-engineer','database-engineer','ui-ux-designer',
  'devops-engineer','technical-writer','security-engineer','mobile-developer','software-architect','project-manager','code-reviewer','business-analyst']
const cuts = [
  'M-37 6Q-48-46 0-43Q51-50 37 18L24-6Q9-11 4-27Q-5-8-37 6Z',
  'M-37 8Q-49-29-34-29Q-28-50-14-43Q-6-55 9-44Q29-48 30-34Q49-31 36 9L24-18Q2-9-24-19Z',
  'M-36 4Q-45-15-29-33Q0-55 30-33L38 4L26-14Q0-28-27-14Z',
  'M-35 11Q-46-18-27-36Q-14-50 20-42Q42-39 34 14L22-12Q4-4-17-16L-25-1Z',
  'M-36 6Q-46-32-22-40Q-4-44 16-49L15-42Q45-43 35 7L25-19Q-9-3-27-17Z'
]
export function Portrait({id}:{id:string}) {
  const index = roles.indexOf(id)
  const i = index<0 ? 14+id.length : index
  const skin = ['#f7bc93','#995533','#d6916a','#f1a775','#75432f','#ffcb9f'][i%6]
  const hair = ['#452733','#251d31','#586373','#321f28','#2f2535','#873c2d','#192633'][i%7]
  const suit = ['#146861','#50499b','#235781','#a43b53','#2c495f','#834886','#9b4a24'][i%7]
  const pastel = ['#bcece0','#ded8fe','#c7e4fd','#ffdbcd','#fbe5b7','#e5d3f5'][i%6]
  const long = i%5===0 || i%5===3
  return <svg viewBox="0 0 300 160" className={'portrait variation-'+i%3} aria-hidden="true">
    <rect width="300" height="160" fill={pastel}/>
    <circle cx="150" cy="102" r="88" fill="#fff" opacity=".42"/>
    <g fill="#fff" opacity=".57">
      <rect x="22" y="20" width="54" height="60" rx="6"/>
      <rect x="225" y="52" width="49" height="6" rx="3"/>
    </g>
    <path d="M49 20v60M22 48h54" stroke={pastel} strokeWidth="4"/>
    <path d="M230 52V32h7v20h4V25h8v27h6l-2-19 6-1 3 20" fill={suit} opacity=".55"/>
    <rect x="95" y="81" width="110" height="76" rx="20" fill="#192b42" opacity=".75"/>
    <g className="character">
      {long && <rect x="108" y="28" width="84" height="92" rx="35" fill={hair}/>}
      <path d="M83 152Q89 99 132 96H168Q211 99 217 152Z" fill={suit}/>
      <path d="M137 79h26v23q-13 16-26 0z" fill={skin}/>
      {i%2 ? <path d="M129 96l21 13 21-13-8 25-13-11-13 11z" fill="#f7faf8"/> :
        <path d="M130 97q20 29 40 0" stroke="#e9fff8" strokeWidth="6" fill="none"/>}
      <g transform="translate(150 57)">
        {i%5===3 && <circle cx="-22" cy="-33" r="17" fill={hair}/>}
        <g fill={skin}>
          <ellipse cx="-32" cy="7" rx="7" ry="9"/><ellipse cx="32" cy="7" rx="7" ry="9"/>
          <rect x="-33" y="-32" width="66" height="73" rx={i%2?27:33}/>
        </g>
        <path d={cuts[i%5]} fill={hair}/>
        {i%4===2 && <path fill={hair} d="M-33 6q10 25 33 13Q21 31 33 6Q31 44 0 44Q-32 43-33 6"/>}
        <path d="M-21-4q6-4 12 0M9-4q6-4 12 0" stroke={hair} strokeWidth="3" strokeLinecap="round" fill="none"/>
        <g className="eyes" fill="#241d29">
          <ellipse cx="-14" cy="6" rx="3" ry="4"/><ellipse cx="14" cy="6" rx="3" ry="4"/>
        </g>
        <path d="M0 7l-3 8h5" fill="none" stroke="#693225" opacity=".45" strokeWidth="2" strokeLinecap="round"/>
        <path d="M-8 22Q0 30 8 22" fill="white" stroke={i%4===2?'#fff':'#652e32'} strokeWidth="2" strokeLinecap="round"/>
        {i%3===0 && <g stroke="#24364b" strokeWidth="2.5" fill="none">
          <rect x="-27" y="-2" width="23" height="18" rx="8"/>
          <rect x="4" y="-2" width="23" height="18" rx="8"/>
          <path d="M-4 4h8"/>
        </g>}
        {i%3===1 && <path d="M-37 0C-39-66 39-66 37 0M-37 1v13m74-13v13" fill="none" stroke="#21334e" strokeWidth="7" strokeLinecap="round"/>}
        {long && <g fill="#ffcf63"><circle cx="-35" cy="17" r="4"/><circle cx="35" cy="17" r="4"/></g>}
      </g>
    </g>
    <path d="M0 144H300V160H0Z" fill="#936144" opacity=".37"/>
    <path d="M0 144H300" stroke="#fff" opacity=".65" strokeWidth="3"/>
    <path d="M45 126q-35-12-23-28 18 3 23 28M45 126q-5-39 8-39 12 10-8 39M46 126q21-28 27-13-6 13-27 13" fill="#358572"/>
    <path d="M29 123h35l-5 23H34z" fill="#fff9ed"/>
    <rect x="230" y="122" width="24" height="24" rx="6" fill={suit}/>
    <path d="M253 126q16 5 0 14" fill="none" stroke={suit} strokeWidth="4"/>
    <path d="M94 111q-1-5 4-5h104q5 0 4 5l-7 36h-98z" fill="#30425c"/>
    <path d="M88 146h124" stroke="#192e48" strokeWidth="5" strokeLinecap="round"/>
    <path d="M150 117l7 8-7 8-7-8z" fill={pastel}/>
  </svg>
}
