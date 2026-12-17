// Reorder only adjacent, independently ready todo rows. Never change an owner.
// The planner updates ready and queue between yields, after all policy checks.
export function* balancedTasks(tasks,boardTasks,ready,receipts,queue){
  const active=new Map()
  for(const task of boardTasks){
    if(task.status==='doing')active.set(task.owner,(active.get(task.owner)??0)+1)
  }
  const eligible=t=>t.status==='todo'&&!receipts.has(t.id)&&t.after.every(id=>ready.has(id))
  for(let i=0;i<tasks.length;){
    if(!eligible(tasks[i])){
      yield {task:tasks[i++]}
      continue
    }
    const groups=new Map()
    while(i<tasks.length&&eligible(tasks[i])){
      const {owner}=tasks[i]
      if(!groups.has(owner))groups.set(owner,{indices:[],offset:0})
      groups.get(owner).indices.push(i++)
    }
    while(groups.size){
      let best
      for(const [owner,{indices,offset}] of groups){
        const doing=active.get(owner)??0
        const queued=queue.filter(row=>row.owner===owner&&row.provider!=='saved'&&row.workload).length
        const index=indices[offset],load=doing+queued
        if(!best||load<best.load||(load===best.load&&index<best.index)){
          best={index,load,doing,queued}
        }
      }
      const task=tasks[best.index],group=groups.get(task.owner)
      if(++group.offset===group.indices.length)groups.delete(task.owner)
      yield {task,workload:{doing:best.doing,queued:best.queued}}
    }
  }
}
