import { refine } from './refine.mjs'
import { registerLocalModels } from './local-models.mjs'
import { registerExamples } from './examples.mjs'
import { registerGithub } from './github.mjs'
import { registerBackup } from './backup.mjs'
import { registerRooms } from './rooms.mjs'
import { registerRuns } from './runs.mjs'
import { registerPlanner } from './planner.mjs'
import { clean as usable } from './artifacts.mjs'
import { registerChat } from './chat.mjs'
import { registerActivity } from './events/activity.mjs'
import { registerProfiles } from './profiles/routes.mjs'
import { credentials, keys, secrets } from './credentials.mjs'
import Fastify from 'fastify'
import { createHash, timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { change, company, line, LockedError } from '../../../scripts/common.mjs'
import { team } from '../../../scripts/team.mjs'
import { reviseTasks, manageProject, board, charter, setTask, validate } from '../../../scripts/workflow.mjs'

const codes = {
  400:'invalid', 401:'unauthorized', 403:'forbidden', 404:'missing',
  409:'conflict', 412:'stale', 413:'too_large', 415:'media_type',
  428:'revision_required', 429:'limit_reached', 500:'internal', 502:'unavailable'
}
function check(ok, statusCode = 400) {
  if (!ok) throw Object.assign(new Error(codes[statusCode]), { statusCode })
}
function fields(body, ...keys) {
  check(body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).length === keys.length &&
    keys.every(k => Object.hasOwn(body,k) && typeof body[k] === 'string'))
  return body
}
function text(value, limit) {
  try { return line(value, 'Text', limit) } catch { check(false) }
}

const tag = data => '"' + createHash('sha256').update(JSON.stringify(data)).digest('hex') + '"'

// Hooks run synchronously inside the CLI lock. Only publish the tag after rename.
function mutate(req, reply, update, id) {
  const expected = req.headers['if-match']
  check(expected !== undefined, 428)
  check(/^"[a-f0-9]{64}"$/.test(expected))
  let revision
  const result = update({
    before(data) {
      check(tag(data) === expected, 412)
      if (id) check(data.tasks.some(t => t.id === id), 404)
    },
    after(data) { revision = tag(data) }
  })
  reply.header('ETag', revision)
  return result
}

function draft(body) {
  const { project, template, brief } = fields(body,'project','template','brief')
  check(/^[a-z][a-z0-9-]{0,47}$/.test(project))
  check(['api','web','mobile','fullstack','devops'].includes(template))
  const value = text(brief,600)
  check(!credentials.test(value) && !secrets.test(value))
  return [project, template, value]
}

function single(req, name, status) {
  const raw = req.rawHeaders ?? []
  let seen = false
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i].toLowerCase() !== name) continue
    check(!seen, status)
    seen = true
  }
  check(!Array.isArray(req.headers[name]), status)
  return req.headers[name]
}

export function buildApi({ token, port = 4317, now = Date.now, transport = fetch, executeClaude, readBuild, mandateOptions, workshop, githubTools = {} } = {}) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw Error('Invalid owner configuration')
  const host = '127.0.0.1:' + port
  const bearer = Buffer.from('Bearer ' + token)
  function authenticate(req) {
    check(single(req,'host',403) === host, 403)
    const origin = single(req,'origin',403)
    check(origin === undefined || origin === 'http://' + host, 403)
    const supplied = Buffer.from(single(req,'authorization',401) ?? '')
    check(supplied.length === bearer.length && timingSafeEqual(supplied,bearer), 401)
  }
  function rejectBadUrl(req, res) {
    let status = 400
    try { authenticate(req) }
    catch (err) { status = err.statusCode === 403 ? 403 : 401 }
    res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'})
    res.end(JSON.stringify({ error:{ code:codes[status] } }))
  }
  const app = Fastify({
    logger:false, bodyLimit:4096, exposeHeadRoutes:false,
    frameworkErrors(_err, req, reply) {
      rejectBadUrl(req.raw, reply.raw)
    },
    routerOptions: {
      onBadUrl(_path, req, res) { rejectBadUrl(req, res) }
    }
  })
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control','no-store')
    authenticate(req.raw)
    single(req.raw,'if-match',400)
    check(!req.raw.url.includes('?'))
    if (req.method === 'GET') {
      check(!req.headers['transfer-encoding'] && Number(req.headers['content-length'] ?? 0) === 0)
    } else if (req.method === 'POST' || req.method === 'PATCH') {
      check(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(single(req.raw,'content-type',415) ?? ''),415)
    }
  })
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('application/json', { parseAs:'buffer' }, async (_req, body) => {
    try { return JSON.parse(new TextDecoder('utf-8',{ fatal:true }).decode(body)) }
    catch { check(false) }
  })
  app.setNotFoundHandler(() => check(false,404))
  app.setErrorHandler((err,_req,reply) => {
    const conflict = /^(Another writer holds |Project ID already used|Task unknown or already completed|Claim the task |Task already claimed|Blocked by |Concurrency limit reached)/.test(err.message)
    const status = conflict ? 409 : Object.hasOwn(codes,err.statusCode) ? err.statusCode : 500
    // A held lock is temporary. The header lets the web app explain it precisely.
    if (err instanceof LockedError) reply.header('Retry-After','1')
    reply.code(status).send({ error:{ code:codes[status] } })
  })

  const key = process.env.WRAPPER_API_KEY
  const sensitive = value => value.includes(token) || Boolean(key && value.includes(key))
  const batchBusy = registerRooms(app, { check, tag, sensitive, transport, key, executeClaude, readBuild, mandateOptions, workshop, uploadDelivery:githubTools.upload })
  registerGithub(app, { check, account:githubTools.account })
  registerRuns(app, { check, tag, sensitive, transport, key, executeClaude })
  registerPlanner(app, { check, text, sensitive, transport, key, executeClaude, ...(workshop?.browser ? { workshop:() => !!workshop.browser() } : {}) })
  registerChat(app, { check, text, now, transport, key, sensitive })
  registerLocalModels(app, { check, safe:value => !sensitive(value) && !credentials.test(value) && !secrets.test(value) })
  registerExamples(app, { check, sensitive, ...(workshop?.camera ? { camera:workshop.camera } : {}) })
  registerProfiles(app, check, tag, sensitive)
  registerActivity(app, { check, tag, text, now })
  registerBackup(app, { check, busy:batchBusy })
  app.get('/v1/company', (_req,reply) => {
    const data = company()
    reply.header('ETag',tag(data))
    return { name:data.name }
  })
  app.patch('/v1/company', (req,reply) => {
    const name = text(fields(req.body,'name').name,80)
    return mutate(req,reply,hooks => change('office/company.json',data => {
      hooks.before(data)
      data.name = name
      hooks.after(data)
      return { name }
    }))
  })
  app.get('/v1/employees', () => ({
    employees:[...team().values()].map(({ id, role, manager, skill }) => ({ id, role, manager, skill }))
  }))
  app.get('/v1/board', (_req,reply) => {
    const data = validate(board())
    reply.header('ETag',tag(data))
    return { projects:data.projects, tasks:data.tasks }
  })
  app.post('/v1/workspace/:id/review',(req,reply)=>{
    const {id}=req.params
    check(/^[a-z][a-z0-9-]{0,47}$/.test(id))
    const {approval}=fields(req.body,'approval')
    const propose=data=>{
      const changes=refine(data,id,check)
      validate(data)
      return {changes,revision:tag([id,changes])}
    }
    if(!approval)return propose(validate(board()))
    return mutate(req,reply,hooks=>reviseTasks(data=>{
      const result=propose(data)
      check(result.changes.length>0 && approval===result.revision,412)
      return result
    },hooks))
  })
  app.post('/v1/workspace/:id', {bodyLimit:16384}, (req,reply)=>{
    const { id }=req.params
    const { action }=req.body??{}
    check(/^[a-z][a-z0-9-]{0,47}$/.test(id))
    check(['create','edit','archive','restore','assign'].includes(action))
    const details={}
    if(action==='create'||action==='edit'){
      const {decisions,...rest}=req.body
      const body=fields(rest,'action','name','brief','repo')
      // Left out means unchanged. An empty list removes them.
      if(decisions!==undefined){
        check(action==='edit'&&Array.isArray(decisions)&&decisions.length<=8)
        details.decisions=decisions.map(value=>text(value,460))
        check(details.decisions.every(value=>usable(value,sensitive)))
      }
      details.name=text(body.name,80)
      details.brief=text(body.brief,600)
      details.repo=body.repo.trim()
      if(details.repo){
        text(details.repo,500)
        let url
        try {url=new URL(details.repo)}catch{check(false)}
        check(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&!url.hash&&!url.search)
      }
    } else if(action==='assign'){
      const body=fields(req.body,'action','title','owner')
      details.title=text(body.title,220)
      details.owner=text(body.owner,80)
    } else fields(req.body,'action')
    check(!sensitive(JSON.stringify(details))&&Object.values(details).flat().every(value=>!credentials.test(value)&&!secrets.test(value)))
    return mutate(req,reply,hooks=>manageProject(id,action,details,hooks,check))
  })
  app.post('/v1/preview', req => ({ plan:charter(...draft(req.body),true) }))
  app.post('/v1/projects', (req,reply) => {
    const args = draft(req.body)
    const plan = mutate(req,reply,hooks => charter(...args,false,hooks))
    reply.code(201)
    return { plan }
  })
  app.patch('/v1/tasks/:id', (req,reply) => {
    const { id } = req.params
    check(/^[PT][0-9]+$/.test(id))
    const status = req.body?.status
    check(['todo','doing','waiting','done'].includes(status))
    let note
    if (status === 'waiting' || status === 'done') {
      note = text(fields(req.body,'status','note').note,status === 'done' ? 350 : 220)
    } else fields(req.body,'status')
    check(!note || !sensitive(note) && !keys.test(note))
    const existing=board().tasks.find(t=>t.id===id)
    check(!(existing?.status==='waiting'&&existing.reason?.startsWith('Review projects/')),409)
    return { task:mutate(req,reply,hooks => setTask(id,status,note,hooks),id) }
  })
  app.get('/v1/approvals', () => ({ available:false, approvals:[] }))
  app.get('/v1/events', () => ({
    events:validate(board()).tasks.map(({ id, status }) => ({ id, status }))
  }))
  return app
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = buildApi({ token:process.env.AI_COMPANY_TOKEN })
  const address = await app.listen({ host:'127.0.0.1', port:4317 })
  console.log(address)
}
