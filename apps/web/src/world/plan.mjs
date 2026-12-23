import {delegated} from '../next-step.mjs'

// Floor plan and staff placement for the living office. Pure logic, no drawing.
// Every working position comes from the board, room members or a run record.
export const size={width:28,depth:18}

// A person sits at x,z and looks along `face` (0 = toward the viewer, PI = away).
const row=(xs,z)=>xs.map(x=>({x,z,face:0,pose:'sit'}))
export const desks={
  'project-manager':row([2.6],8.1)[0],'business-analyst':row([5.2],8.1)[0],
  'ui-ux-designer':row([2.6],11.3)[0],'technical-writer':row([5.2],11.3)[0],
  'software-architect':row([10.2],8.1)[0],'backend-developer':row([12.8],8.1)[0],'database-engineer':row([15.4],8.1)[0],
  'frontend-developer':row([10.2],11.3)[0],'mobile-developer':row([12.8],11.3)[0],'devops-engineer':row([15.4],11.3)[0],
  cto:row([20.6],8.1)[0],'security-engineer':row([23.2],8.1)[0],
  'qa-engineer':row([20.6],11.3)[0],'code-reviewer':row([23.2],11.3)[0]
}
export const ownerDesk={x:3.4,z:1.5,face:0,pose:'sit'}
export const door={x:27.4,z:14.6}
export const tables=[{x:11.3,z:3},{x:18.7,z:3}]
const chairs=({x,z})=>[
  {x,z:z-1.25,face:0},{x:x-1.3,z:z-1.25,face:0},{x:x+1.3,z:z-1.25,face:0},
  {x:x-2.45,z,face:Math.PI/2},{x:x+2.45,z,face:-Math.PI/2},
  {x:x-.7,z:z+1.25,face:Math.PI},{x:x+.7,z:z+1.25,face:Math.PI}
].map(seat=>({...seat,pose:'sit'}))
export const meetings=tables.map(chairs)
export const visitors=[3.4,2.2,4.6,1.2,2.8,4,1.7].map((x,i)=>({x,z:i<4?3.9:4.8,face:Math.PI,pose:'stand'}))
export const breaks=[
  {x:2.3,z:15.1,face:0,pose:'sit'},{x:9.6,z:14.7,face:Math.PI*.42,pose:'drink'},{x:3.7,z:15.1,face:0,pose:'sit'},
  {x:10.9,z:14.7,face:-Math.PI*.42,pose:'drink'},{x:15.1,z:15.7,face:Math.PI/2,pose:'play'},{x:19.9,z:15.7,face:-Math.PI/2,pose:'play'}
]

// Blocked areas as [x1,z1,x2,z2]. Rooms open through the gaps in their front wall.
export const blocks=[
  [7.3,0,7.7,5.8],[14.8,0,15.2,5.8],[22.3,0,22.7,5.8],
  [0,5.5,5.1,5.9],[6.5,5.5,12.7,5.9],[14.1,5.5,20.1,5.9],[21.5,5.5,25.6,5.9],[27,5.5,28,5.9],
  [2,2,4.8,3.1],[0,0,1.1,3.4],
  ...tables.map(({x,z})=>[x-1.9,z-.75,x+1.9,z+.75]),
  [23.3,.3,27.4,2.2],
  ...Object.values(desks).map(({x,z})=>[x-1,z+.45,x+1,z+1.45]),
  [1.4,14.7,4.6,15.6],[1.8,16.4,4.2,17.4],[8.6,13.3,12,14.2],[15.9,14.9,19.1,16.5]
]

const step=.5
const cols=size.width/step, rows=size.depth/step
const inside=(x,z,pad=.28)=>x<.4||z<.4||x>size.width-.4||z>size.depth-.4||
  blocks.some(([a,b,c,d])=>x>a-pad&&x<c+pad&&z>b-pad&&z<d+pad)
const open=Array.from({length:cols*rows},(_,i)=>!inside((i%cols+.5)*step,(Math.floor(i/cols)+.5)*step))
const cell=(x,z)=>[Math.min(cols-1,Math.max(0,Math.floor(x/step))),Math.min(rows-1,Math.max(0,Math.floor(z/step)))]
const point=i=>({x:(i%cols+.5)*step,z:(Math.floor(i/cols)+.5)*step})

// A seat sits inside furniture padding, so walking starts and ends at the closest free cell.
function nearest({x,z}){
  const [cx,cz]=cell(x,z)
  let best=-1,distance=Infinity
  for(let r=0;r<6&&best<0;r++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){
    const c=cx+a,d=cz+b,i=d*cols+c
    if(c<0||d<0||c>=cols||d>=rows||!open[i])continue
    const p=point(i),far=(p.x-x)**2+(p.z-z)**2
    if(far<distance){best=i;distance=far}
  }
  return best
}
function clear(a,b){
  const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.15)
  for(let i=1;i<n;i++)if(inside(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n,.2))return false
  return true
}
export function route(from,to){
  const start=nearest(from),end=nearest(to)
  if(start<0||end<0)return [{x:to.x,z:to.z}]
  const cost=new Float64Array(open.length).fill(Infinity),back=new Int32Array(open.length).fill(-1)
  const goal=point(end),queue=[[0,start]]
  cost[start]=0
  while(queue.length){
    let m=0
    for(let i=1;i<queue.length;i++)if(queue[i][0]<queue[m][0])m=i
    const [,at]=queue.splice(m,1)[0]
    if(at===end)break
    const c=at%cols,r=Math.floor(at/cols)
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const x=c+a,z=r+b,next=z*cols+x
      if((!a&&!b)||x<0||z<0||x>=cols||z>=rows||!open[next]||(a&&b&&(!open[r*cols+x]||!open[z*cols+c])))continue
      const total=cost[at]+Math.hypot(a,b)
      if(total>=cost[next])continue
      cost[next]=total;back[next]=at
      const p=point(next)
      queue.push([total+Math.hypot(p.x-goal.x,p.z-goal.z)/step,next])
    }
  }
  if(end!==start&&back[end]<0)return [{x:to.x,z:to.z}]
  const cells=[]
  for(let i=end;i>=0;i=back[i])cells.unshift(point(i))
  // Pull the path straight wherever nothing stands in the way.
  const path=[cells[0]]
  for(let i=0;i<cells.length-1;){
    let j=cells.length-1
    while(j>i+1&&!clear(cells[i],cells[j]))j--
    path.push(cells[j]);i=j
  }
  return [...path,{x:to.x,z:to.z}]
}

const live=report=>report&&['running','stopping'].includes(report.state)
// One position per employee. `mode` names the evidence behind it.
export function place({employees,tasks,rooms=[],reports={},off=[]}){
  const result={},free=Object.entries(desks).filter(([id])=>!employees.some(e=>e.id===id)).map(([,spot])=>spot)
  const home={}
  for(const {id} of employees)home[id]=desks[id]??free.shift()
  const set=(id,value)=>{if(home[id]&&!result[id])result[id]={id,...value,spot:value.spot??home[id]}}
  for(const id of off)if(!tasks.some(t=>t.owner===id&&t.status==='doing'))set(id,{mode:'off'})
  // A run in progress outranks everything else.
  for(const [project,report] of Object.entries(reports)){
    if(!live(report))continue
    const task=tasks.find(t=>t.id===report.current&&t.project===project)
    const actor=report.actor||task?.owner
    if(!task||!actor)continue
    const seat=home[task.owner]
    if(actor!==task.owner&&seat)set(actor,{mode:'review',task:task.id,project,partner:task.owner,
      spot:{x:seat.x+1.25,z:seat.z-.1,face:-Math.PI/2,pose:'stand'}})
    else set(actor,{mode:'live',task:task.id,project})
  }
  const doing=tasks.filter(t=>t.status==='doing')
  const busy=id=>result[id]||doing.some(t=>t.owner===id)
  let table=0
  for(const task of doing){
    const room=rooms.find(r=>r.id===task.id)
    if(!room||result[task.owner]||table>=meetings.length)continue
    const people=[...new Set([room.lead,...room.participants])]
      .filter(id=>home[id]&&!result[id]&&(id===task.owner||!busy(id))).slice(0,meetings[table].length)
    if(people.length<2||!people.includes(task.owner))continue
    people.forEach((id,i)=>set(id,{mode:'meeting',task:task.id,project:task.project,table,spot:meetings[table][i]}))
    table++
  }
  for(const task of doing)set(task.owner,{mode:'work',task:task.id,project:task.project})
  // Work the orchestrator still handles stays at its desk instead of queueing at the owner.
  for(const task of tasks)if(task.status==='waiting'&&delegated(reports[task.project],task.id))set(task.owner,{mode:'work',task:task.id,project:task.project})
  let queue=0
  for(const task of tasks)if(task.status==='waiting'&&!delegated(reports[task.project],task.id)&&home[task.owner]&&!result[task.owner])
    set(task.owner,{mode:'owner',task:task.id,project:task.project,spot:visitors[queue++]})
  for(const {id} of employees)set(id,{mode:'free'})
  return result
}

// Board changes worth a moment on screen: a delivery handed over, or work accepted.
export function moments(before,after){
  return after.flatMap(task=>{
    const old=before.find(t=>t.id===task.id)
    if(!old||old.status===task.status)return []
    if(task.status==='waiting')return [{kind:'delivery',owner:task.owner,task:task.id}]
    return task.status==='done'?[{kind:'accepted',owner:task.owner,task:task.id}]:[]
  })
}
