import { closeSync, existsSync, mkdirSync, openSync, unlinkSync } from 'node:fs'
import { change, json, path } from '../../../../scripts/common.mjs'
import { board } from '../../../../scripts/workflow.mjs'

const file = 'office/memory/private/activity.json'
const limit = 4096
const lifetime = 15 * 60 * 1000

// Hold the CLI board lock until the local record is committed. Never mutate
// the board, create a grant or dispatch an action from the activity log.
function append(update) {
  const lock = path('office/board/tasks.json.lock')
  let fd
  try { fd = openSync(lock, 'wx') } catch (err) {
    if (err.code === 'EEXIST') throw Error('Another writer holds the board')
    throw err
  }
  try {
    mkdirSync(path('office/memory/private'), { recursive:true, mode:0o700 })
    return change(file, update, [])
  } finally {
    closeSync(fd)
    unlinkSync(lock)
  }
}

export function registerActivity(app, { check, tag, text, now }) {
  function validate(events) {
    check(Array.isArray(events) && events.length <= limit &&
      events.every((e, i) => e?.seq === i + 1), 500)
  }

  app.get('/v1/activity/:cursor', req => {
    check(/^(0|[1-9]\d{0,3})$/.test(req.params.cursor))
    const start = Number(req.params.cursor)
    const log = existsSync(path(file)) ? json(file) : []
    validate(log)
    check(start <= log.length, 409)
    const events = log.slice(start, start + 100)
    return { events, cursor:start + events.length }
  })

  function parse(input) {
    check(input && typeof input === 'object' && !Array.isArray(input))
    const { kind, taskId } = input
    check(typeof taskId === 'string' && /^[PT]\d+$/.test(taskId))
    const size = Object.keys(input).length
    if (kind === 'note' || kind === 'summary') {
      check(size === 3)
      return { kind, taskId, text:text(input.text, 600) }
    }
    if (kind === 'review') {
      check(size === 6 && input.cost === 0)
      return { kind, taskId, action:text(input.action,120), target:text(input.target,220),
        diff:text(input.diff,600), cost:0 }
    }
    const { review, decision } = input
    check(kind === 'decision' && size === 4 && Number.isSafeInteger(review) && review > 0 &&
      ['approve','reject'].includes(decision))
    return { kind, taskId, review, decision }
  }

  app.post('/v1/activity', (req, reply) => {
    const item = parse(req.body)
    check(!JSON.stringify(item).includes(req.headers.authorization.slice(7)))
    const event = append(log => {
      validate(log)
      check(log.length < limit, 409)
      const data = board()
      check(data.tasks.some(task => task.id === item.taskId), 404)
      const at = now()
      if (item.kind === 'review' || item.kind === 'decision') {
        const revision = req.headers['if-match']
        check(revision !== undefined, 428)
        check(/^"[a-f0-9]{64}"$/.test(revision))
        check(revision === tag(data), 412)
        if (item.kind === 'review') {
          Object.assign(item, { revision, expires:at + lifetime })
        } else {
          const source = log[item.review - 1]
          check(source?.kind === 'review' && source.taskId === item.taskId && source.cost === 0, 409)
          check(source.revision === revision && source.at <= at && at < source.expires, 412)
          check(!log.some(e => e.kind === 'decision' && e.review === item.review), 409)
        }
      }
      const entry = { ...item, seq:log.length + 1, at }
      log.push(entry)
      return entry
    })
    reply.code(201)
    return { event }
  })
}
