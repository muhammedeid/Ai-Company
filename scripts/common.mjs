import { readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, readdirSync } from 'node:fs'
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
export function slug(value) {
  requireThat(/^[a-z][a-z0-9-]{0,47}$/.test(value ?? ''), 'Use a short lowercase ID with letters, numbers or hyphens.')
  return value
}
export const names = folder => readdirSync(path(folder)).filter(x => x.endsWith('.md')).map(x => slug(x.slice(0,-3))).sort()
export const company = () => json('office/company.json')
export function entry(fn) {
  try { fn() } catch (error) { console.error(error.message); process.exitCode = 1 }
}
// Acquire a single-writer lock before reading. Never truncate the live JSON.
export function change(file, update, initial, lockFile = file) {
  const target = path(file)
  const lock = path(lockFile) + '.lock'
  let fd
  try { fd = openSync(lock, 'wx') } catch (e) {
    if (e.code === 'EEXIST') throw Error('Another writer holds ' + file + '.lock. Retry later.')
    throw e
  }
  try {
    let state
    try { state = json(file) } catch (e) {
      if (e.code !== 'ENOENT' || initial === undefined) throw e
      state = initial
    }
    const result = update(state)
    const temp = target + '.' + process.pid + '.tmp'
    writeFileSync(temp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', flush: true })
    renameSync(temp, target)
    return result
  } finally {
    closeSync(fd)
    unlinkSync(lock)
  }
}
