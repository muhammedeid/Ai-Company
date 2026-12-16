import { createServer } from 'node:https'
import { request } from 'node:http'
import { pathToFileURL } from 'node:url'

export function endpoint(name) {
  if (name === undefined) return { sni:'office.internal', host:'office.internal:8443' }
  const labels = typeof name === 'string' ? name.split('.') : []
  if (labels.length < 2 || name.length > 253 ||
      !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      !/^[a-z]{2,63}$/.test(labels.at(-1))) {
    throw Error('OFFICE_PUBLIC_HOST must be a lowercase DNS name without scheme, port or path')
  }
  return { sni:name, host:name }
}
const upstream = '127.0.0.1:4317'
const allowed = new Set(['origin','host','authorization','content-type','content-length','if-match'])

export function route(req, { host,sni } = endpoint()) {
  if (!req.socket.authorized || req.socket.servername !== sni) return null
  const h = Object.create(null)
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    const key = req.rawHeaders[i].toLowerCase()
    if (key === 'transfer-encoding' || key === 'expect') return null
    if (!allowed.has(key)) continue
    if (Object.hasOwn(h,key)) return null
    h[key] = req.rawHeaders[i+1]
  }
  if (h.host !== host || !['GET','POST','PATCH'].includes(req.method)) return null
  if (h.origin !== undefined || req.method !== 'GET') {
    if (h.origin !== 'https://' + host) return null
    h.origin = 'http://' + upstream
  }
  if (!/^\/(?!\/)[^?#\\\s]*$/.test(req.url)) return null
  if (req.method !== 'GET' && !h['content-length']) return null
  if (req.method === 'GET' && Number(h['content-length'] ?? 0) !== 0) return null
  h.host = upstream
  return { hostname:'127.0.0.1', port:4317, method:req.method, path:req.url, headers:h, agent:false }
}

function forward(req,res,site) {
  const target = route(req,site)
  const fail = status => {
    if (res.headersSent) return res.destroy()
    res.writeHead(status,{'cache-control':'no-store',connection:'close'}).end()
  }
  if (!target) return fail(403)
  const outgoing = request(target,reply => {
    const headers = {'cache-control':'no-store'}
    for (const key of ['content-type','etag','content-security-policy','x-content-type-options',
      'referrer-policy','cross-origin-resource-policy','content-length']) {
      if (reply.headers[key] !== undefined) headers[key] = reply.headers[key]
    }
    res.writeHead(reply.statusCode,headers)
    reply.on('error',()=>res.destroy()).pipe(res)
  })
  outgoing.on('error',()=>fail(502))
  outgoing.setTimeout(150000,()=>outgoing.destroy())
  res.on('close',()=>outgoing.destroy())
  req.on('error',()=>outgoing.destroy()).pipe(outgoing)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { OFFICE_TLS_CERT:cert, OFFICE_TLS_KEY:key, OFFICE_CLIENT_CA:ca } = process.env
  if (!cert || !key || !ca) throw Error('Missing gateway certificate, key or dedicated client CA')
  const site = endpoint(process.env.OFFICE_PUBLIC_HOST)
  createServer({ cert,key,ca,requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2' },
    (req,res)=>forward(req,res,site))
    .listen(8443,'127.0.0.1')
}
