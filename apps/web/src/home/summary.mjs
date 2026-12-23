import {nextStep,priority} from '../next-step.mjs'

// Work that waits for the owner, as opposed to work that can simply continue.
const calm=['preview','mandate','active','blocked']

// Read-only view of board and run records. It never starts or accepts anything.
export function summarize(projects,tasks,reports){
  const steps=[],running=[],deliveries=[]
  for(const {id} of projects){
    const report=reports[id]
    if(!report)continue
    if(['running','stopping'].includes(report.state))running.push({project:id,id:report.current??'',queued:report.queue.length})
    const step=nextStep(id,tasks,{...report,occupied:false})
    if(step)steps.push({...step,project:id,attention:!calm.includes(step.action)})
    for(const item of report.items){
      const task=tasks.find(row=>row.id===item.id&&row.project===id)
      if(task)deliveries.push({project:id,id:item.id,title:task.title,owner:item.owner,files:item.files.length,accepted:task.status==='done'})
    }
  }
  // Finish open work before starting more. Capacity is limited to two tasks by default.
  const order=priority.flatMap(action=>action==='active'?[]:action==='preview'?['active','preview']:[action])
  steps.sort((a,b)=>order.indexOf(a.action)-order.indexOf(b.action))
  // Pending decisions first, then the latest delivery of each project.
  return {steps,running,deliveries:deliveries.reverse().sort((a,b)=>Number(a.accepted)-Number(b.accepted)).slice(0,5)}
}
export function suggestId(taken){
  let n=1
  while(taken.includes('project-'+n))n++
  return 'project-'+n
}
