import { createHmac, randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, unlinkSync } from 'node:fs'
import { change, json, path } from '../../../../scripts/common.mjs'
import { baseTeam, overrides, profile, profileFile, team } from '../../../../scripts/team.mjs'
import { board } from '../../../../scripts/workflow.mjs'

function snapshot(saved, base) {
  const routes = json('office/routing.json')
  return {
    profiles:[...team(saved, base).values()].map(profile),
    skills:[...base.values()].map(a => a.skill),
    routes:Object.keys(routes),
    models:Object.fromEntries(Object.entries(routes).map(([route, settings]) =>
      [route, settings.model ?? (route === 'instinct' ? 'instinct' : '')]))
  }
}

// A suspension and a CLI claim must not both pass against the old state.
function save(update) {
  const lock = path('office/board/tasks.json.lock')
  let fd
  try { fd = openSync(lock, 'wx') } catch (err) {
    if (err.code === 'EEXIST') throw Error('Another writer holds the board')
    throw err
  }
  try {
    mkdirSync(path('office/memory/private'), { recursive:true, mode:0o700 })
    return change(profileFile, update, {})
  } finally {
    closeSync(fd)
    unlinkSync(lock)
  }
}

export function registerProfiles(app, check, tag, sensitive) {
  const secret = randomBytes(32)
  app.get('/v1/profiles', (_req, reply) => {
    const data = snapshot(overrides(), baseTeam())
    reply.header('ETag', tag(data))
    return data
  })

  function edit(req, reply, commit) {
    const expected = req.headers['if-match']
    check(expected !== undefined, 428)
    check(/^"[a-f0-9]{64}"$/.test(expected))
    const draft = req.body
    check(draft && typeof draft.id === 'string' && !sensitive(JSON.stringify(draft)))
    function review(saved) {
      const base = baseTeam()
      const current = tag(snapshot(saved, base))
      if (!commit) check(expected === current, 412)
      check(base.has(draft.id))
      let next
      try { next = snapshot({ ...saved, [draft.id]:draft }, base) }
      catch { check(false) }
      const item = next.profiles.find(p => p.id === draft.id)
      const proof = '"' + createHmac('sha256', secret).update(current + tag(item)).digest('hex') + '"'
      if (commit) check(expected === proof, 412)
      if (!item.active) check(!board().tasks.some(t => t.owner === item.id && t.status === 'doing'), 409)
      if (commit) {
        const { allowed, ...record } = item
        saved[item.id] = record
      }
      reply.header('ETag', commit ? tag(next) : proof)
      return { profile:item }
    }
    return commit ? save(review) : review(overrides())
  }
  app.post('/v1/profiles/preview', (req, reply) => edit(req, reply, false))
  app.patch('/v1/profiles', (req, reply) => edit(req, reply, true))
}
