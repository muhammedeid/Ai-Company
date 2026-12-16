function sprintPlan(config,tasks,now=Date.now()){
  const {goal,stories,capacity,start,end,wip=2}=config
  const valid=s=>typeof s==='string'&&s.trim().length>0
  const positive=n=>Number.isSafeInteger(n)&&n>0
  const from=Date.parse(start),until=Date.parse(end)
  if(!valid(goal)||!positive(capacity)||!positive(wip)||wip>2||!(until>from)||until-from>28*86400000||!Number.isFinite(now)) throw Error('Invalid goal, capacity, WIP or timebox')
  if(!Array.isArray(stories)||!stories.length) throw Error('Missing backlog')
  const byId=new Map(tasks.map(t=>[t.id,t]))
  if(byId.size!==tasks.length) throw Error('Duplicate task')
  const assigned=new Set(),names=new Set(),scope=new Set(),backlog=[]
  let remaining=capacity
  for(const story of stories){
    if(!valid(story.id)||names.has(story.id)||!valid(story.value)||!valid(story.acceptance)||!positive(story.points)||!Array.isArray(story.tasks)||!story.tasks.length) throw Error('Invalid story')
    names.add(story.id)
    for(const id of story.tasks){
      if(!valid(id)||!byId.has(id)||assigned.has(id)) throw Error('Missing or repeated task '+id)
      assigned.add(id)
    }
    if(story.points>remaining){backlog.push(story.id);continue}
    remaining-=story.points
    for(const id of story.tasks) scope.add(id)
  }
  // Keep the forecast stable across daily reads. Dependencies outside
  // the sprint remain visible as blockers, never added to capacity silently.
  const phase=now<from?'planning':now>=until?'review':'active'
  const states=new Map(),visiting=new Set()
  function inspect(id){
    if(states.has(id))return states.get(id)
    if(visiting.has(id))throw Error('Circular dependency '+id)
    const task=byId.get(id)
    if(!task)throw Error('Unknown dependency '+id)
    visiting.add(id)
    const blockedBy=(task.after??[]).filter(dep=>inspect(dep).state!=='done')
    visiting.delete(id)
    let state=task.status
    if(blockedBy.length)state='blocked'
    else if(task.ci!=null&&task.ci.status!=='passed')state='check-ci'
    else if(state==='done'&&task.verified!==true)state='verify'
    else if(state==='todo')state='ready'
    else if(!['done','doing','waiting'].includes(state))throw Error('Unknown status '+id)
    const row={id,state,blockedBy}
    states.set(id,row)
    return row
  }
  const rows=[...scope].map(inspect)
  const slots=Math.max(0,wip-tasks.filter(t=>t.status==='doing').length)
  const next=phase==='active'?rows.filter(r=>r.state==='ready').slice(0,slots).map(r=>r.id):[]
  const increment=[],unfinished=[]
  for(const story of stories){
    if(!scope.has(story.tasks[0]))continue
    const complete=story.tasks.every(id=>inspect(id).state==='done')&&story.accepted===true
    if(complete)increment.push(story.id)
    else unfinished.push(story.id)
  }
  const external=[...states.values()].filter(r=>!scope.has(r.id)&&r.state!=='done')
  return {goal,phase,remaining,rows,external,next,increment,unfinished,backlog:phase==='review'?[...unfinished,...backlog]:backlog}
}

module.exports={sprintPlan}
