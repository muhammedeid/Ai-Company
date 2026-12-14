import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { buildApi } from '../apps/api/src/server.mjs'

async function check() {
  const token = randomBytes(32).toString('hex')
  const api = buildApi({ token, port: 4317 })
  const host = '127.0.0.1:4317'
  async function request(route, payload) {
    const response = await api.inject({
      method: payload ? 'POST' : 'GET', url: '/v1/' + route, payload,
      headers: { host, authorization: 'Bearer ' + token }
    })
    assert.equal(response.statusCode, 200)
    return response
  }

  try {
    const denied = await api.inject({ method: 'GET', url: '/v1/company', headers: { host } })
    assert.equal(denied.statusCode, 401)
    const { name } = (await request('company')).json()
    assert.ok(typeof name === 'string' && name.trim())
    const { employees } = (await request('employees')).json()
    assert.ok(Array.isArray(employees) && employees.length)
    const board = await request('board')
    const { projects, tasks } = board.json()
    assert.ok(Array.isArray(projects) && Array.isArray(tasks))
    assert.match(board.headers.etag, /^"[a-f0-9]{64}"$/)
    const { plan } = (await request('preview', {
      project: 'check-' + randomUUID(), template: 'api', brief: 'List sample items'
    })).json()
    assert.ok(typeof plan === 'string' && plan.trim())
    assert.equal((await request('board')).headers.etag, board.headers.etag)
    const count = (rows, label) => rows.length + ' ' + label + (rows.length === 1 ? '' : 's')
    console.log(['API OK', count(employees, 'employee'), count(projects, 'project'),
      count(tasks, 'task'), 'preview left board unchanged'].join(' | '))
  } finally {
    await api.close()
  }
}

check().catch(() => {
  console.error('API check failed. Verify dependencies and local state, then retry with an idle board.')
  process.exitCode = 1
})
