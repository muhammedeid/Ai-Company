import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { change, company, criteriaLimit, json, line, path, read, requireThat, slug } from './common.mjs'
import { team } from './team.mjs'

const file = 'office/board/tasks.json'
const privateFile = 'office/memory/private/board.json'
const currentFile = () => existsSync(path(privateFile)) ? privateFile : file
export const board = () => json(currentFile())
export function initializeWorkspace() {
  mkdirSync(path('office/memory/private'),{recursive:true})
  if (currentFile() === file) change(privateFile,validate,validate(json(file)),file)
  return validate(board())
}
const phases = ['todo','doing','waiting','done']
const pending = (data,t) => t.after.filter(id => !data.tasks.some(x => x.id === id && x.status === 'done'))
export const ready = (data,t) => t.status === 'todo' && !pending(data,t).length
export function describe(data,t) {
  const deps = pending(data,t)
  return [t.id, t.project, t.status, t.owner, t.title,
    deps.length ? 'needs ' + deps.join(',') : '', t.reason || t.result].filter(Boolean).join(' | ')
}
// Restore checks pass the profiles and settings that a backup will bring back.
export function validate(data, staff = team(), config = company()) {
  line(config.name,'Company name',80)
  requireThat(Number.isInteger(config.maxConcurrentTasks) && config.maxConcurrentTasks > 0, 'Invalid parallelism')
  requireThat(config.automaticProviderCalls === false && config.extraSpendLimit === 0, 'This version supports offline mode only.')
  requireThat(data.version === 1 && Array.isArray(data.tasks) && Array.isArray(data.projects), 'Invalid board')
  const projects = new Set()
  for (const p of data.projects) {
    requireThat(!projects.has(slug(p.id)), 'Duplicate project')
    projects.add(p.id)
    line(p.brief, 'Project brief', 600)
    if (p.archived !== undefined) requireThat(typeof p.archived === 'boolean','Invalid project state')
    if (p.name !== undefined) line(p.name,'Project name',80)
    if (p.repo !== undefined) line(p.repo,'Repository',500)
    if (p.path !== undefined) requireThat(p.path === 'short','Invalid project path')
    if (p.decisions !== undefined) {
      requireThat(Array.isArray(p.decisions) && p.decisions.length > 0 && p.decisions.length <= 9,'Invalid project decisions')
      for (const text of p.decisions) line(text,'Project decision',460)
    }
  }
  let plannedRoutes
  const seen = new Map()
  let active = 0
  for (const t of data.tasks) {
    line(t.title,'Task title')
    if (['route','modelId','acceptance','rationale'].some(k => Object.hasOwn(t,k))) {
      requireThat(typeof t.route === 'string' && Object.hasOwn(plannedRoutes ??= json('office/routing.json'),t.route),'Unknown planned route')
      requireThat(typeof t.modelId === 'string','Missing model selection')
      if (t.modelId) line(t.modelId,'Model',100)
      line(t.acceptance,'Acceptance',criteriaLimit)
      line(t.rationale,'Assignment rationale')
    }
    if (t.maker !== undefined) requireThat(['opus','sonnet','google'].includes(t.maker),'Unknown maker')
    if (t.topics !== undefined) requireThat(Array.isArray(t.topics) && t.topics.length > 0 && t.topics.length <= 24 &&
      t.topics.every(word => typeof word === 'string' && /^\S{2,40}$/.test(word)),'Invalid task topics')
    requireThat(/^[PT]\d+$/.test(t.id) && !seen.has(t.id) && projects.has(t.project), 'Invalid task ID or project ' + t.id)
    requireThat(staff.has(t.owner) && phases.includes(t.status), 'Unknown owner or state for ' + t.id)
    requireThat(Array.isArray(t.after) && new Set(t.after).size === t.after.length &&
      t.after.every(id => seen.get(id)?.project === t.project), 'Dependencies must be distinct earlier tasks in the same project.')
    if (['doing','done'].includes(t.status)) requireThat(t.after.every(id => seen.get(id).status === 'done'), 'Unfinished dependencies for ' + t.id)
    if (t.status === 'doing') {
      requireThat(!data.projects.find(p=>p.id===t.project).archived,'Blocked by archived project')
      requireThat(staff.get(t.owner).active, 'Blocked by suspended employee')
      active++
    }
    if (t.status === 'done') line(t.result,'Result',350)
    if (t.status === 'waiting') line(t.reason,'Waiting reason')
    seen.set(t.id,t)
  }
  requireThat(active <= config.maxConcurrentTasks, 'Concurrency limit reached. Finish or pause a task.')
  return data
}
function edit(fn, hooks) {
  mkdirSync(path("office/board"), { recursive: true })
  return change(currentFile(), data => {
    validate(data)
    hooks?.before(data)
    const result = fn(data)
    validate(data)
    hooks?.after(data)
    return result
  }, hooks ? undefined : { version: 1, projects: [{id: 'company', brief: 'Build the company software from the approved plan.'}], tasks: [] },file)
}
function add(data, project, owner, title, after, id) {
  requireThat(!data.projects.find(p=>p.id===project)?.archived,'Blocked by archived project')
  requireThat(team().get(owner)?.active !== false, 'Blocked by suspended employee')
  id ??= 'T' + String(data.tasks.filter(x => x.id.startsWith('T')).length + 1).padStart(3,'0')
  const task = { id, project, owner, title: line(title,'Task title'), after, status:'todo' }
  data.tasks.push(task)
  return task
}
export function cards() {
  return namesForPlan().map(id => {
    const [header,,owner,after,paths] = read('docs/tasks/' + id + '.md').split('\n')
    requireThat(header.startsWith('# ' + id + ' ') && owner.startsWith('Owner: ') &&
      after.startsWith('After: ') && paths.startsWith('Paths: '), 'Invalid card ' + id)
    return { id, title: header.slice(6), owner: owner.slice(7), after: after === 'After: none' ? [] : after.slice(7).split(',') }
  })
}
function namesForPlan() {
  return readdirSync(path('docs/tasks')).filter(name => /^P\d{2}\.md$/.test(name)).sort().map(name => name.slice(0,3))
}
export function seed() {
  return edit(data => {
    let count = 0
    for (const card of cards()) {
      const t = data.tasks.find(x => x.id === card.id)
      if (t) {
        requireThat(t.title === card.title && t.owner === card.owner && t.after.join() === card.after.join(), 'Plan mismatch ' + t.id)
      } else {
        add(data,'company',card.owner,card.title,card.after,card.id)
        count++
      }
    }
    return count + ' planning tasks added.'
  })
}
export const addTask = (owner,title,project='company',after='') =>
  edit(data => add(data, project, owner, title, after ? after.split(',') : []))

export function setTask(id, status, note, hooks) {
  return edit(data => {
    const t = data.tasks.find(x => x.id === id)
    requireThat(t && t.status !== 'done', 'Task unknown or already completed.')
    requireThat(phases.includes(status), 'Unknown status')
    requireThat(status !== 'done' || t.status === 'doing', 'Claim the task with set ID doing first.')
    requireThat(status !== 'doing' || t.status !== 'doing', 'Task already claimed.')
    if (status === 'doing') requireThat(!pending(data,t).length, 'Blocked by ' + pending(data,t).join(', '))
    if (status === 'waiting') t.reason = line(note, 'Waiting reason')
    else delete t.reason
    if (status === 'done') t.result = line(note,'Result',350)
    t.status = status
    return t
  }, hooks)
}
export function charter(project, template, brief, preview, hooks) {
  const rows = json('office/templates/projects.json')[template]
  requireThat(Array.isArray(rows),'Choose api, web, mobile, fullstack or devops.')
  const build = data => {
    requireThat(!data.projects.some(p => p.id === slug(project)), 'Project ID already used')
    data.projects.push({ id:project, template, brief:line(brief,'Project brief',600) })
    const ids = []
    for (const [owner,title,parents] of rows) ids.push(add(data,project,owner,title,parents.map(i=>ids[i-1])).id)
    validate(data)
    return data.tasks.filter(t=>t.project === project).map(t=>describe(data,t)).join('\n')
  }
  return preview ? build(board()) : edit(build, hooks)
}

export function commitPlan(project, brief, review, decisions = [], way = '') {
  return edit(data => {
    const tasks = review(data)
    requireThat(!data.projects.some(p => p.id === slug(project)), 'Project ID already used')
    data.projects.push({ id:project, brief:line(brief,'Project brief',600), ...(decisions.length ? { decisions } : {}), ...(way ? { path:way } : {}) })
    const ids = []
    for (const { owner, title, after, route, modelId, acceptance, reason, maker, topics } of tasks) {
      const task = add(data,project,owner,title,after.map(i => ids[i]))
      Object.assign(task,{ route, modelId, acceptance:line(acceptance,'Acceptance',criteriaLimit), rationale:line(reason,'Rationale'), ...(maker ? { maker } : {}), ...(topics ? { topics } : {}) })
      ids.push(task.id)
    }
    return { id:project }
  }, { before() {}, after() {} })
}

export function reviseTasks(review,hooks) {
  return edit(review,hooks)
}

// All project edits use the same lock and revision as the task board.
export function manageProject(id,action,details,hooks,check) {
  return edit(data=>{
    let project=data.projects.find(p=>p.id===id)
    if(action==='create'){
      check(!project,409)
      project={id}
      data.projects.push(project)
    }
    check(project,404)
    if(action==='archive'||action==='restore'){
      check(id!=='company',403)
      check(!data.tasks.some(t=>t.project===id && t.status==='doing'),409)
      project.archived=action==='archive'
    } else {
      check(!project.archived,409)
      if(action==='assign'){
        check(team().get(details.owner)?.active,409)
        return add(data,id,details.owner,details.title,[])
      }
      // The owner's word about topics was given for the earlier text.
      if(project.brief!==details.brief)for(const t of data.tasks)if(t.project===id)delete t.topics
      // The path was chosen for the decisions of the plan. Other decisions bring the full reviews back.
      if(details.decisions&&JSON.stringify(details.decisions)!==JSON.stringify(project.decisions??[]))delete project.path
      project.brief=details.brief
      project.name=details.name
      if(details.decisions?.length)project.decisions=details.decisions
      else if(details.decisions)delete project.decisions
      if(details.repo)project.repo=details.repo
      else delete project.repo
    }
    return project
  },hooks)
}
