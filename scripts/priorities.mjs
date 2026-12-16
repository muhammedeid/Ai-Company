// Board validation guarantees every dependency occurs earlier in the same project.
export function priorities(data,project,staff,limit){
  const scope=data.projects.find(p=>p.id===project)
  if(!scope||scope.archived)throw Error('Expected an active project')
  const open=data.tasks.filter(t=>t.project===project&&t.status!=='done')
  const rows=new Map(open.map(task=>[task.id,{task,needs:[],depth:0,unlocks:0}]))
  for(const row of rows.values()){
    row.needs=row.task.after.filter(id=>rows.has(id))
    row.state=row.task.status!=='todo'?row.task.status:row.needs.length?'blocked':
      staff.get(row.task.owner)?.active?'ready':'inactive'
  }
  for(const row of [...rows.values()].reverse()){
    for(const id of row.needs){
      const parent=rows.get(id)
      parent.depth=Math.max(parent.depth,row.depth+1)
      if(row.needs.length===1&&row.task.status==='todo'&&staff.get(row.task.owner)?.active)parent.unlocks++
    }
  }
  const order=['doing','waiting','inactive','ready','blocked']
  const ranked=[...rows.values()].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||
    b.depth-a.depth||b.unlocks-a.unlocks)
  const available=Math.max(0,limit-data.tasks.filter(t=>t.status==='doing').length)
  return {available,ranked}
}

export function report(data,project,staff,limit){
  const {available,ranked}=priorities(data,project,staff,limit)
  return [project+' | available company slots '+available+'/'+limit,
    ...ranked.map(({task:t,state,needs,depth,unlocks})=>[
      state,t.id,t.owner,t.title,'chain depth '+depth,'direct unlocks '+unlocks,
      needs.length?'needs '+needs.join(','):'',t.reason
    ].filter(Boolean).join(' | '))].join('\n')
}
