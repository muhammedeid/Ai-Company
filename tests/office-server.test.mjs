import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { buildOffice } from '../apps/api/src/office.mjs'

const host = '127.0.0.1:4317'
const origin = 'http://' + host
const token = randomBytes(32).toString('hex')
const authorization = 'Bearer ' + token

async function fixture(t, options = {}) {
  const dist = mkdtempSync(join(tmpdir(), 'office-test-'))
  t.after(() => rmSync(dist, { recursive:true, force:true }))
  mkdirSync(join(dist, 'assets'))
  writeFileSync(join(dist, 'index.html'), '<main>Office</main>')
  for (const name of ['index-abcd_123.js', 'index-abc123XY.css', 'private.js', 'index-abcd_123.js.map']) {
    writeFileSync(join(dist, 'assets', name), 'asset')
  }
  let code
  const app = buildOffice({ dist, showCode:value => { code = value }, ...options })
  t.after(() => app.close())
  await app.ready()
  const send = (url, headers = {}, method = 'GET', payload) =>
    app.inject({ method, url, headers:{ host, ...headers }, payload })
  const pair = (value = code, headers = {}) =>
    send('/session', { origin, ...headers }, 'POST', { code:value })
  return { send, pair, code, app, latest:() => code }
}

test('only the exact local build paths are public', async t => {
  const { send } = await fixture(t, { token })
  for (const path of ['/', '/index.html', '/assets/index-abcd_123.js', '/assets/index-abc123XY.css']) {
    const res = await send(path)
    assert.equal(res.statusCode, 200)
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.match(res.headers['content-security-policy'], /default-src 'none'/)
    assert.equal(res.headers['access-control-allow-origin'], undefined)
    assert.ok(!res.body.includes(token))
  }
  for (const path of ['/assets/private.js', '/assets/index-abcd_123.js.map', '/office/company.json', '/?debug=1']) {
    assert.equal((await send(path)).statusCode, 404)
  }
  assert.equal((await send('/', { host:'localhost:4317' })).statusCode, 403)
  assert.equal((await send('/', { origin:'null' })).statusCode, 403)
  const preview = '/preview/00000000-0000-0000-0000-000000000000/index.html'
  assert.equal((await send(preview, { origin:'null' })).statusCode, 404)
  assert.equal((await send(preview, { host:'localhost:4317' })).statusCode, 403)
  assert.equal((await send(preview, { origin:'null' }, 'POST', {})).statusCode, 403)
})

test('configured bearer bypasses pairing and API retains authentication and revision checks', async t => {
  const { send, pair, code } = await fixture(t, { token })
  assert.equal(code, undefined)
  assert.equal((await pair('00000000')).statusCode, 403)
  assert.equal((await send('/v1/company')).statusCode, 401)
  assert.equal((await send('/v1/company', { authorization, origin:'https://example.org' })).statusCode, 403)
  assert.equal((await send('/v1/company', { authorization:[authorization, authorization] })).statusCode, 401)
  const res = await send('/v1/company', { authorization })
  assert.equal(res.statusCode, 200)
  assert.match(res.headers.etag, /^"[a-f0-9]{64}"$/)
  assert.equal((await send('/v1/company', { authorization, origin }, 'PATCH', { name:res.json().name })).statusCode, 428)
})

test('only same-origin JSON can exchange the code once', async t => {
  const { send, pair, code } = await fixture(t)
  assert.match(code, /^[0-9]{8}$/)
  assert.equal((await send('/session', {}, 'POST', { code })).statusCode, 403)
  assert.equal((await pair(code, { origin:[origin, origin] })).statusCode, 403)
  assert.equal((await send('/session', { origin, 'content-type':'text/plain' }, 'POST', String(code))).statusCode, 415)
  assert.equal((await send('/session', { origin }, 'POST', { code, extra:true })).statusCode, 400)
  const res = await pair()
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.match(res.json().token, /^[a-f0-9]{64}$/)
  assert.equal((await pair()).statusCode, 403)
  const api = await send('/v1/approvals', { authorization:'Bearer ' + res.json().token })
  assert.equal(api.statusCode, 200)
  assert.deepEqual(api.json(), { available:false, approvals:[] })
})

test('pairing expires and five failed guesses lock out the code', async t => {
  let time = 0
  const expired = await fixture(t, { now:() => time })
  time = 300000
  assert.equal((await expired.pair()).statusCode, 403)
  const { pair, code } = await fixture(t)
  const wrong = code === '00000000' ? '00000001' : '00000000'
  for (let i = 0; i < 5; i++) assert.equal((await pair(wrong)).statusCode, 401)
  assert.equal((await pair()).statusCode, 429)
})

test('the terminal can replace a used or limited code without ending open sessions', async t => {
  const { send, pair, code, app, latest } = await fixture(t)
  const first = (await pair()).json().token
  app.renewCode()
  const second = latest()
  assert.match(second, /^[0-9]{8}$/)
  if (second !== code) assert.equal((await pair(code)).statusCode, 401)
  assert.equal((await pair(second)).json().token, first)
  assert.equal((await send('/v1/company', { authorization:'Bearer ' + first })).statusCode, 200)
  app.renewCode()
  const wrong = latest() === '00000000' ? '00000001' : '00000000'
  for (let i = 0; i < 5; i++) assert.equal((await pair(wrong)).statusCode, 401)
  assert.equal((await pair(latest())).statusCode, 429)
  app.renewCode()
  assert.equal((await pair(latest())).statusCode, 200)
})

test('a configured owner key never enables terminal codes', async t => {
  const { pair, app, latest } = await fixture(t, { token })
  app.renewCode()
  assert.equal(latest(), undefined)
  assert.equal((await pair('00000000')).statusCode, 403)
})
