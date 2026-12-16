// Only public install resources are cached. Never cache a live page or API response.
const name = 'ai-company-public-v1'
const files = new Map([
  ['/offline.html', 'text/html'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png']
])

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const entries = await Promise.all([...files].map(async ([path, mime]) => {
      const response = await fetch(path, {cache:'no-store', credentials:'omit', redirect:'error'})
      if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== mime)
        throw Error('Invalid offline resource')
      return [path,response]
    }))
    const cache = await caches.open(name)
    await Promise.all(entries.map(([path,response]) => cache.put(path,response)))
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys())
      if (key !== name && /^ai-company-public-v\d+$/.test(key)) await caches.delete(key)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.search ||
      req.headers.has('authorization') || req.headers.has('range')) return
  const page = req.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)
  if (!page && !files.has(url.pathname)) return
  event.respondWith(fetch(req).catch(async error => {
    const cache = await caches.open(name)
    const fallback = await cache.match(page ? '/offline.html' : url.pathname)
    if (!fallback) throw error
    return fallback
  }))
})
