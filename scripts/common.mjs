import { readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, readdirSync, rmSync, statSync } from 'node:fs'
import { hostname } from 'node:os'
import { threadId } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const path = rel => join(root, rel)
export const read = rel => readFileSync(path(rel), 'utf8').replaceAll('\r\n', '\n')
export const json = rel => JSON.parse(read(rel))
export function requireThat(condition, message) {
  if (!condition) throw Error(message)
}
export function line(value, label, limit = 220) {
  requireThat(typeof value === 'string' && value.trim() && value.length <= limit &&
    !/[\x00-\x1f\x7f\u2028\u2029]/u.test(value), label + ' must be one nonempty line up to ' + limit + ' characters.')
  return value.trim()
}
// One interface can carry every wish of the owner about it, so its criteria need more room than a title.
export const criteriaLimit = 600
// A delivery is accepted by the owner or, within a mandate, by the orchestrator.
export const acceptedAs = (result, folder) => ['Owner','Orchestrator'].some(by =>
  result?.startsWith(by + ' accepted ' + (folder ? folder + ' ' : 'projects/')))
export function slug(value) {
  requireThat(/^[a-z][a-z0-9-]{0,47}$/.test(value ?? ''), 'Use a short lowercase ID with letters, numbers or hyphens.')
  return value
}
export const names = folder => readdirSync(path(folder)).filter(x => x.endsWith('.md')).map(x => slug(x.slice(0,-3))).sort()
export const company = () => json('office/company.json')
export function entry(fn) {
  try { fn() } catch (error) { console.error(error.message); process.exitCode = 1 }
}
// Retry only the atomic replacement of an already written worker journal.
export function replaceJournal(temp,target,rename=renameSync,platform=process.platform){
  for(let attempt=0;;attempt++){
    try{return rename(temp,target)}
    catch(error){
      if(platform!=='win32'||attempt>=3||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10*(2**attempt))
    }
  }
}

export class LockedError extends Error {}
const held = new Set()
const abandonedAfter = 60000

// A lock names its owner. Recover it only when that owner provably cannot
// return: the process is gone from this host, or this same thread restarted
// with a recycled PID. Unknown hosts and other threads count as alive.
export function abandoned(lock) {
  let owner
  try { owner = JSON.parse(readFileSync(lock, 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return false
  }
  if (!owner || !Number.isSafeInteger(owner.pid) || owner.pid <= 0 || typeof owner.host !== 'string') {
    // Written by an older version, or the owner died before naming itself.
    const stat = statSync(lock, { throwIfNoEntry:false })
    return Boolean(stat) && Date.now() - stat.mtimeMs > abandonedAfter
  }
  if (owner.host !== hostname()) return false
  if (owner.pid === process.pid) return owner.thread === threadId && !held.has(lock)
  try { process.kill(owner.pid, 0); return false } catch (e) { return e.code === 'ESRCH' }
}

// Serialize recovery so a second process cannot remove the replacement lock.
function recover(lock) {
  const guard = lock + '.recovery'
  let fd
  try { fd = openSync(guard, 'wx') } catch { return false }
  try {
    if (!abandoned(lock)) return false
    unlinkSync(lock)
    return true
  } finally {
    closeSync(fd)
    unlinkSync(guard)
  }
}

export function withLock(file, action) {
  const lock = path(file) + '.lock'
  let fd
  for (let attempt = 0; fd === undefined; attempt++) {
    try { fd = openSync(lock, 'wx') } catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (attempt || !abandoned(lock) || !recover(lock)) {
        throw new LockedError('Another writer holds ' + file + '.lock. Retry later.')
      }
    }
  }
  held.add(lock)
  try {
    writeFileSync(fd, JSON.stringify({ pid:process.pid, thread:threadId, host:hostname() }))
    return action()
  } finally {
    held.delete(lock)
    closeSync(fd)
    unlinkSync(lock)
  }
}

// Acquire a single-writer lock before reading. Never truncate the live JSON.
export function change(file, update, initial, lockFile = file) {
  const target = path(file)
  return withLock(lockFile, () => {
    let state
    try { state = json(file) } catch (e) {
      if (e.code !== 'ENOENT' || initial === undefined) throw e
      state = initial
    }
    const result = update(state)
    const temp = target + '.' + process.pid + '.tmp'
    // A leftover with this name can only come from an interrupted save.
    rmSync(temp, { force:true })
    writeFileSync(temp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', flush: true })
    if(/^office\/memory\/private\/worker-[a-z0-9-]+\.json$/.test(file)){
      try{replaceJournal(temp,target)}
      catch(error){
        // Only remove the temporary file created exclusively by this write.
        try{unlinkSync(temp)}catch{}
        throw error
      }
    }else renameSync(temp, target)
    return result
  })
}
