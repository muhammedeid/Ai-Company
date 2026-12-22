import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync, mkdtempSync } from 'node:fs'
import { hostname } from 'node:os'
import { basename, join } from 'node:path'
import { threadId } from 'node:worker_threads'
import { change, LockedError, path, withLock } from '../scripts/common.mjs'

function fixture(t) {
  const dir = mkdtempSync(path('lock-check-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const file = basename(dir) + '/data.json'
  writeFileSync(path(file), '{"n":0}')
  const lock = path(file) + '.lock'
  const owner = value => writeFileSync(lock, typeof value === 'string' ? value : JSON.stringify(value))
  return { file, lock, owner, bump:() => change(file, data => ++data.n) }
}
const gone = () => spawnSync(process.execPath, ['-e','']).pid

test('a save recovers a lock and temporary file left by a dead process', t => {
  const f = fixture(t)
  f.owner({ pid:gone(), thread:0, host:hostname() })
  writeFileSync(path(f.file) + '.' + process.pid + '.tmp', 'partial')
  assert.equal(f.bump(), 1)
  assert.equal(existsSync(f.lock), false)
  assert.equal(existsSync(f.lock + '.recovery'), false)
  assert.equal(JSON.parse(readFileSync(path(f.file))).n, 1)
})

test('a killed writer does not block the next one', t => {
  const f = fixture(t)
  const code = `import {withLock} from ${JSON.stringify(new URL('../scripts/common.mjs',import.meta.url).href)}
withLock(${JSON.stringify(f.file)},()=>process.kill(process.pid,'SIGKILL'))`
  spawnSync(process.execPath, ['--input-type=module','-e',code])
  assert.equal(existsSync(f.lock), true)
  assert.equal(f.bump(), 1)
})

test('live, foreign and other-thread owners keep their lock', t => {
  const f = fixture(t)
  for (const owner of [
    { pid:process.ppid, thread:0, host:hostname() },
    { pid:gone(), thread:0, host:'another-host' },
    { pid:process.pid, thread:threadId + 1, host:hostname() },
    '', 'not json'
  ]) {
    f.owner(owner)
    assert.throws(f.bump, LockedError)
    assert.equal(existsSync(f.lock), true)
  }
  assert.equal(JSON.parse(readFileSync(path(f.file))).n, 0)
})

test('an unnamed lock is recovered only after a minute', t => {
  const f = fixture(t)
  f.owner('')
  assert.throws(f.bump, LockedError)
  const old = new Date(Date.now() - 61000)
  utimesSync(f.lock, old, old)
  assert.equal(f.bump(), 1)
})

test('a recycled PID recovers its own old lock but never a lock it holds now', t => {
  const f = fixture(t)
  f.owner({ pid:process.pid, thread:threadId, host:hostname() })
  assert.equal(f.bump(), 1)
  withLock(f.file, () => assert.throws(f.bump, LockedError))
  assert.throws(() => withLock(f.file, () => { throw Error('stop') }), /stop/)
  assert.equal(f.bump(), 2)
})
