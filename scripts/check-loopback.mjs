import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  throw Error('Requires a GitHub-hosted Actions runner.')
}

const origin = 'http://127.0.0.1:4317'
const token = randomBytes(32).toString('hex')
const child = spawn(process.execPath, ['apps/api/src/server.mjs'], {
  env: { AI_COMPANY_TOKEN: token }, stdio: ['ignore', 'pipe', 'ignore'],
  timeout: 25000, killSignal: 'SIGKILL', windowsHide: true
})
const lines = createInterface({ input: child.stdout })
const closed = once(child, 'close').catch(() => {})
try {
  const [address] = await Promise.race([
    once(lines, 'line', { signal: AbortSignal.timeout(10000) }),
    closed.then(() => { throw Error('Server stopped before listening.') })
  ])
  assert.ok(address === origin)
  const read = headers => fetch(origin + '/v1/company', {
    headers, redirect: 'error', signal: AbortSignal.timeout(5000)
  })
  const denied = await read({})
  assert.equal(denied.status, 401)
  await denied.body?.cancel()
  const response = await read({ authorization: 'Bearer ' + token })
  assert.equal(response.status, 200)
  const { name } = await response.json()
  assert.ok(typeof name === 'string' && name.trim())
  console.log('Loopback authentication and company read passed.')
} catch {
  console.error('Loopback smoke test failed.')
  process.exitCode = 1
} finally {
  lines.close()
  child.kill('SIGKILL')
  await closed
}
