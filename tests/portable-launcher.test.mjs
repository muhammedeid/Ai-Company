import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { path, root } from '../scripts/common.mjs'

const run = (file, ...args) => spawnSync(process.execPath, [path(file), ...args], { cwd:root, encoding:'utf8' })

test('the portable launcher accepts the current source as already connected', () => {
  for (const file of ['scripts/connect-agy.mjs','scripts/connect-provider-settings.mjs']) {
    const result = run(file)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /pending: 0\s*$/)
  }
})

test('an unknown launcher option prints usage without a stack trace', () => {
  const result = run('scripts/office-portable.mjs', '--help')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /^Usage:/)
  assert.doesNotMatch(result.stderr, /\n\s+at /)
})
