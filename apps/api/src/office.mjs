import { claudeModel, enableClaude } from './claude.mjs'
import { initializeWorkspace } from '../../../scripts/workflow.mjs'
import Fastify from 'fastify'
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildApi } from './server.mjs'

const host = '127.0.0.1:4317'
const origin = 'http://' + host
const web = fileURLToPath(new URL('../../web/dist/', import.meta.url))
const policy = "default-src 'none'; manifest-src 'self'; worker-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src blob:; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"

// Snapshot the build once. No request value ever becomes a filesystem path.
function loadBuild(dist) {
  const files = new Map()
  const assets = join(dist, 'assets')
  const index = join(dist, 'index.html')
  if (!lstatSync(dist).isDirectory() || !lstatSync(assets).isDirectory() ||
      !lstatSync(index).isFile()) throw Error('Invalid web build')
  const home = { type:'text/html', body:readFileSync(index) }
  files.set('/', home)
  files.set('/index.html', home)
  const mobile = new Map([
    ['manifest.webmanifest', 'application/manifest+json'],
    ['sw.js', 'text/javascript'],
    ['icon-192.png', 'image/png'],
    ['icon-512.png', 'image/png'],
    ['offline.html', 'text/html']
  ])
  for (const [name, type] of mobile) {
    const path = join(dist, name)
    const stat = lstatSync(path, { throwIfNoEntry:false })
    if (stat?.isFile() && stat.nlink === 1) files.set('/' + name, { type, body:readFileSync(path) })
  }
  for (const file of readdirSync(assets, { withFileTypes:true })) {
    if (!file.isFile() || !/^[\w.-]+-[\w-]{8,64}\.(js|css|woff2)$/.test(file.name)) continue
    const type = file.name.endsWith('.js') ? 'text/javascript' : file.name.endsWith('.css') ? 'text/css' : 'font/woff2'
    files.set('/assets/' + file.name, { type, body:readFileSync(join(assets, file.name)) })
  }
  return files
}

function unique(raw, name) {
  if (Array.isArray(raw.headers[name])) return false
  let count = 0
  for (let i = 0; i < (raw.rawHeaders?.length ?? 0); i += 2) {
    if (raw.rawHeaders[i].toLowerCase() === name && ++count > 1) return false
  }
  return true
}

function fail(reply, status, code) {
  return reply.code(status).send({ error:{ code } })
}

export function buildOffice({ dist = web, token, showCode, now = Date.now } = {}) {
  const owner = token === undefined ? randomBytes(32).toString('hex') : token
  const api = buildApi({ token:owner })
  const files = loadBuild(dist)
  let expected
  let expires
  let attempts = 5
  const app = Fastify({
    logger:false, bodyLimit:256, exposeHeadRoutes:false,
    frameworkErrors(_err, _req, reply) { fail(reply, 400, 'invalid') },
    routerOptions:{
      onBadUrl(_url, _req, res) {
        res.writeHead(400, { 'Content-Type':'application/json', 'Cache-Control':'no-store' })
        res.end('{"error":{"code":"invalid"}}')
      }
    }
  })
  // Replaces any earlier code. Only the terminal calls this, never a request.
  function renew() {
    const code = randomInt(100000000).toString().padStart(8, '0')
    expected = Buffer.from(code)
    expires = now() + 300000
    attempts = 5
    showCode(code)
  }
  app.decorate('renewCode', () => { if (token === undefined && showCode) renew() })
  app.addHook('onReady', async () => {
    await api.ready()
    if (token === undefined) {
      if (!showCode) throw Error('Interactive terminal or owner configuration required')
      renew()
    }
  })
  app.addHook('onClose', async () => { await api.close() })
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    reply.header('Content-Security-Policy', policy)
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('Cross-Origin-Resource-Policy', 'same-origin')
    const raw = req.raw
    const supplied = raw.headers.origin
    // A delivered page runs in a sandbox without an origin, so it cannot use anything below.
    if (req.method === 'GET' && raw.url.startsWith('/preview/') && unique(raw, 'host') && raw.headers.host === host) {
      const file = api.page(raw.url)
      if (!file) return fail(reply, 404, 'missing')
      return reply.headers(file.headers).type(file.type).send(file.body)
    }
    if (!unique(raw, 'host') || raw.headers.host !== host || !unique(raw, 'origin') ||
        (supplied !== undefined && supplied !== origin)) return fail(reply, 403, 'forbidden')

    // Hand the original stream to Fastify before parsing. The API authenticates
    // against the original raw headers and retains its own limits and ETags.
    if (raw.url.startsWith('/v1/')) {
      reply.hijack()
      api.routing(raw, reply.raw)
      return
    }
    if (raw.url === '/session' && req.method === 'POST') {
      if (supplied !== origin) return fail(reply, 403, 'forbidden')
      if (!unique(raw, 'content-type') ||
          !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(raw.headers['content-type'] ?? '')) {
        return fail(reply, 415, 'media_type')
      }
      return
    }
    const asset = req.method === 'GET' && files.get(raw.url)
    if (!asset) return fail(reply, 404, 'missing')
    if (raw.url === '/offline.html') {
      reply.header('Content-Security-Policy', "default-src 'none'; script-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
      return reply.type('text/html; charset=utf-8').send(asset.body)
    }
    if (asset.type === 'image/png' || asset.type === 'font/woff2') return reply.type(asset.type).send(asset.body)
    if(asset.type==='text/html'){
      const nonce=randomBytes(18).toString('base64')
      reply.header('Content-Security-Policy',policy.replace("style-src 'self'", "style-src 'self' 'report-sample' 'nonce-"+nonce+"'"))
      return reply.type('text/html; charset=utf-8').send(asset.body.toString().replace('<head>','<head><meta name="preview-style" content="'+nonce+'">'))
    }
    return reply.type(asset.type + '; charset=utf-8').send(asset.body)
  })
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('application/json', { parseAs:'buffer' }, async (_req, body) => body)
  app.post('/session', (req, reply) => {
    if (!expected || now() >= expires) return fail(reply, 403, 'forbidden')
    if (!attempts) return fail(reply, 429, 'limited')
    // Accept one literal code field only, including when keys are repeated.
    const match = /^[ \r\n\t]*\{[ \r\n\t]*"code"[ \r\n\t]*:[ \r\n\t]*"([0-9]{8})"[ \r\n\t]*\}[ \r\n\t]*$/.exec(req.body?.toString())
    if (!match) return fail(reply, 400, 'invalid')
    attempts--
    if (!timingSafeEqual(expected, Buffer.from(match[1]))) return fail(reply, 401, 'unauthorized')
    expected = undefined
    return { token:owner }
  })
  app.setErrorHandler((err, _req, reply) => {
    if (err.statusCode === 413) return fail(reply, 413, 'too_large')
    return fail(reply, 400, 'invalid')
  })
  return app
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if(process.argv.includes('--claude')){
    enableClaude()
    console.log(claudeModel({active:true,route:'claude-standard',modelId:'sonnet'})
      ? 'Claude CLI found. Login is checked before sending. Check subscription limits and turn off extra usage.'
      : 'Claude CLI unavailable. Set AI_COMPANY_CLAUDE_PATH to the trusted native executable and restart. Manual mode available.')
  }
  initializeWorkspace()
  let code
  const app = buildOffice({
    token:process.env.AI_COMPANY_TOKEN,
    showCode:process.stdin.isTTY && process.stdout.isTTY ? value => { code = value } : undefined
  })
  await app.listen({ host:'127.0.0.1', port:4317 })
  process.stdout.write(origin + '\n')
  if (!['CLAUDE','INSTINCT','AGY'].some(name => process.env['AI_COMPANY_ENABLE_' + name] === '1')) {
    process.stdout.write('AI replies are off for this launch. To use Claude, Instinct and Antigravity, stop and run: npm run start:all\n')
  }
  if (code) {
    const print = () => {
      process.stdout.write('One-time pairing code (5 minutes): ' + code + '\n')
      code = undefined
    }
    print()
    process.stdout.write('Press Enter here for a new code after a refresh or lock. Signed-in devices stay signed in.\n')
    process.stdin.on('data', () => {
      app.renewCode()
      print()
    })
  }
}
