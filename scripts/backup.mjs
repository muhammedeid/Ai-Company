// One-file backup of the local Office data. Shared by the CLI and the owner API.
// The API only creates and verifies. Restoring is a CLI action with the Office stopped.
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createConnection } from 'node:net'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abandoned, json, line, path, root, withLock } from './common.mjs'
import { overrides, team } from './team.mjs'
import { board, validate } from './workflow.mjs'

export const API_LIMITS = Object.freeze({ files:2000, bytes:64 * 1024 * 1024 })
export const CLI_LIMITS = Object.freeze({ files:10000, bytes:256 * 1024 * 1024 })
// Base64 grows data by a third. The margin covers names and hashes.
export const encodedLimit = limits => Math.ceil(limits.bytes / 3) * 4 + limits.files * 1024 + 1024

export class BackupError extends Error {
  constructor(message, statusCode = 400) { super(message); this.statusCode = statusCode }
}
function need(ok, message, statusCode) {
  if (!ok) throw new BackupError(message, statusCode)
}

const companyFile = 'office/company.json'
const privateDir = 'office/memory/private'
const boardFile = privateDir + '/board.json'
const profilesFile = privateDir + '/profiles.json'
const safetyDir = 'office/backups'
const device = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(\.|$)/i
const hash = buffer => createHash('sha256').update(buffer).digest('hex')
const fold = value => value.normalize('NFC').toUpperCase().toLowerCase()
const stat = rel => lstatSync(path(rel), { throwIfNoEntry:false })

export function excluded(rel) {
  return rel.split('/').some(part => /^(node_modules|\.git|dist|\.gitkeep)$/i.test(part) ||
    /^\.env/i.test(part) || /\.(lock|recovery|tmp|bak)$/i.test(part))
}
function portable(rel) {
  return typeof rel === 'string' && rel.length <= 1024 && rel.isWellFormed() &&
    !/[\x00-\x1f\x7f-\x9f\\:<>"|?*]/.test(rel) &&
    rel.split('/').every(part => part && part !== '.' && part !== '..' && !/[. ]$/.test(part) &&
      Buffer.byteLength(part) <= 255 && !device.test(part))
}
function inRoots(rel) {
  return rel === companyFile || rel.startsWith(privateDir + '/') ||
    (rel.startsWith('projects/') && rel.split('/').length > 2)
}

// List current data without following links. Skipped entries are reported, never read.
function scan() {
  const found = [], skipped = []
  function visit(rel, info) {
    if (excluded(rel)) return
    if (info.isDirectory()) {
      for (const name of readdirSync(path(rel)).sort()) {
        const child = rel + '/' + name
        const next = stat(child)
        if (next) visit(child, next)
        else skipped.push(child)
      }
    } else if (!inRoots(rel)) return
    else if (info.isFile() && info.nlink === 1 && portable(rel)) found.push({ path:rel, size:info.size })
    else skipped.push(rel)
  }
  // A linked root would silently leave its data out of the backup.
  for (const rel of ['office', 'office/memory', privateDir, 'projects']) {
    need(!stat(rel)?.isSymbolicLink(), rel + ' is a symbolic link. Use a real folder before backing up.', 409)
  }
  for (const rel of [companyFile, privateDir, 'projects']) {
    const info = stat(rel)
    if (info) visit(rel, info)
  }
  return { found, skipped }
}

function readRegular(rel) {
  const fd = openSync(path(rel), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const info = fstatSync(fd)
    need(info.isFile() && info.nlink === 1, rel + ' changed while it was read. Retry.', 409)
    return readFileSync(fd)
  } finally { closeSync(fd) }
}

function gather(limits) {
  const { found, skipped } = scan()
  const tooLarge = 'The data is larger than the limit of ' + limits.files + ' files or ' +
    limits.bytes / 1024 / 1024 + ' MiB.'
  need(found.length <= limits.files && found.reduce((sum, file) => sum + file.size, 0) <= limits.bytes, tooLarge, 413)
  let bytes = 0
  const files = found.map(file => {
    const content = readRegular(file.path)
    bytes += content.length
    need(bytes <= limits.bytes, tooLarge, 413)
    return { path:file.path, size:content.length, sha256:hash(content), data:content.toString('base64') }
  })
  return { backup:{ format:'ai-office-backup', version:1, createdAt:new Date().toISOString(), files }, skipped }
}

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
function parseJson(buffer, label) {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(buffer)) }
  catch { throw new BackupError(label + ' is not valid JSON. The file may be truncated.') }
}

// The board must satisfy the rules that will apply after the restore.
function checkContent(content) {
  if (![companyFile, profilesFile, boardFile].some(rel => content.has(rel))) return { projects:[], tasks:[] }
  const pick = (rel, current) => content.has(rel) ? parseJson(content.get(rel), rel) : current()
  try {
    const config = pick(companyFile, () => json(companyFile))
    need(config !== null && typeof config === 'object' && !Array.isArray(config), 'Invalid company settings.')
    // The office runs without these two, so a backup must not require them.
    if (config.id !== undefined) line(config.id, 'Company ID', 48)
    line(config.name, 'Company name', 80)
    need(config.maxRetries === undefined || Number.isInteger(config.maxRetries) && config.maxRetries >= 0 && config.maxRetries <= 100, 'Invalid retry limit.')
    const data = validate(pick(boardFile, board), team(pick(profilesFile, overrides)), config)
    return content.has(boardFile) ? data : { projects:[], tasks:[] }
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError('Board, profiles or company settings are invalid: ' + error.message)
  }
}

// Validate a whole backup. Nothing is written.
export function inspect(backup, limits = CLI_LIMITS) {
  need(exact(backup, ['format', 'version', 'createdAt', 'files']) && backup.format === 'ai-office-backup',
    'This is not an Office backup.')
  need(backup.version === 1, 'Unsupported backup version.')
  const { createdAt, files } = backup
  need(typeof createdAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(createdAt) &&
    !Number.isNaN(Date.parse(createdAt)), 'Invalid backup date.')
  need(Array.isArray(files), 'Invalid file list.')
  need(files.length <= limits.files, 'The backup has too many files.', 413)
  const content = new Map(), names = new Set(), folders = new Map()
  let bytes = 0
  for (const file of files) {
    need(exact(file, ['path', 'size', 'sha256', 'data']), 'Invalid file entry.')
    const { path:rel, size, sha256, data } = file
    need(portable(rel) && inRoots(rel) && !excluded(rel), 'Unsafe or unexpected path: ' + JSON.stringify(rel).slice(0, 200))
    need(Number.isSafeInteger(size) && size >= 0 && typeof data === 'string' && typeof sha256 === 'string',
      'Invalid file entry: ' + rel)
    bytes += size
    need(bytes <= limits.bytes, 'The backup is larger than the size limit.', 413)
    need(data.length === Math.ceil(size / 3) * 4, 'Size mismatch: ' + rel)
    const buffer = Buffer.from(data, 'base64')
    need(buffer.toString('base64') === data, 'Invalid encoding: ' + rel)
    need(buffer.length === size, 'Size mismatch: ' + rel)
    need(hash(buffer) === sha256, 'Checksum mismatch: ' + rel)
    const parts = rel.split('/')
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/')
      const seen = folders.get(fold(folder))
      need(seen === undefined || seen === folder, 'Folder names differ only by case: ' + folder)
      folders.set(fold(folder), folder)
    }
    need(!names.has(fold(rel)), 'Duplicate path: ' + rel)
    names.add(fold(rel))
    content.set(rel, buffer)
  }
  for (const name of names) need(!folders.has(name), 'A path is both a file and a folder.')
  const data = checkContent(content)
  return { createdAt, files:content.size, bytes, projects:data.projects.length, tasks:data.tasks.length,
    projectIds:data.projects.map(p => p.id), content }
}

// Holding the board lock keeps board, profile and activity writers out while files are read.
export function createBackup(limits = CLI_LIMITS) {
  mkdirSync(path('office/board'), { recursive:true })
  return withLock('office/board/tasks.json', () => {
    const { backup, skipped } = gather(limits)
    // Never hand out a file that restore would refuse.
    try { inspect(backup, limits) }
    catch (error) { throw new BackupError('Cannot create a restorable backup. ' + error.message, 409) }
    return { backup, skipped }
  })
}

export function readBackup(file, limits = CLI_LIMITS) {
  const info = lstatSync(file, { throwIfNoEntry:false })
  need(info?.isFile(), 'Backup file not found: ' + file)
  need(info.size <= encodedLimit(limits), 'The backup file is larger than the limit.', 413)
  return inspect(parseJson(readFileSync(file), 'The backup'), limits)
}

export function officeRunning(port = 4317) {
  return new Promise(done => {
    const socket = createConnection({ host:'127.0.0.1', port })
    const finish = running => { socket.destroy(); done(running) }
    socket.setTimeout(2000, () => finish(true))
    socket.once('connect', () => finish(true))
    socket.once('error', error => finish(error.code !== 'ECONNREFUSED'))
  })
}
function liveLocks() {
  return ['office', 'office/board', privateDir].flatMap(folder => !stat(folder) ? [] :
    readdirSync(path(folder)).filter(name => name.endsWith('.lock') && !abandoned(path(folder + '/' + name)))
      .map(name => folder + '/' + name))
}
function batchActive() {
  if (!stat(privateDir)) return false
  return readdirSync(path(privateDir)).filter(name => /^worker-[a-z0-9-]+\.json$/.test(name)).some(name => {
    try { return ['running', 'stopping'].includes(json(privateDir + '/' + name).state) } catch { return false }
  })
}

// Compare with the destination and refuse anything that could write outside it.
function planRestore(content) {
  const listings = new Map()
  const add = [], replace = [], same = []
  for (const [rel, buffer] of content) {
    const parts = rel.split('/')
    let info
    for (let i = 0; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/')
      if (!listings.has(folder)) listings.set(folder, readdirSync(folder ? path(folder) : root))
      const clash = listings.get(folder).find(name => name !== parts[i] && fold(name) === fold(parts[i]))
      need(!clash, 'An existing name differs only by case: ' + [folder, clash].filter(Boolean).join('/'), 409)
      const current = parts.slice(0, i + 1).join('/')
      info = stat(current)
      if (!info) break
      need(!info.isSymbolicLink(), 'Refusing to restore through a symbolic link: ' + current, 409)
      need(i === parts.length - 1 ? info.isFile() && info.nlink === 1 : info.isDirectory(),
        'The destination is not a plain file or folder: ' + current, 409)
    }
    if (!info) add.push(rel)
    else (readRegular(rel).equals(buffer) ? same : replace).push(rel)
  }
  const kept = scan().found.map(file => file.path).filter(rel => !content.has(rel))
  return { add, replace, same, kept }
}

function writeAtomic(rel, buffer, mode) {
  const target = path(rel)
  const temp = target + '.' + process.pid + '.tmp'
  try {
    writeFileSync(temp, buffer, { flag:'wx', mode, flush:true })
    chmodSync(temp, mode)
    renameSync(temp, target)
  } catch (error) {
    try { unlinkSync(temp) } catch {}
    throw error
  }
}
function makeParents(rel, created) {
  const parts = dirname(rel).split('/')
  for (let i = 1; i <= parts.length; i++) {
    const folder = parts.slice(0, i).join('/')
    if (folder === '.' || stat(folder)) continue
    mkdirSync(path(folder), { mode:0o700 })
    created.push(folder)
  }
}

function saveSafetyCopy() {
  const { backup } = gather(CLI_LIMITS)
  if (!stat(safetyDir)) mkdirSync(path(safetyDir), { recursive:true, mode:0o700 })
  need(stat(safetyDir).isDirectory(), safetyDir + ' must be a real folder.', 409)
  const file = safetyDir + '/pre-restore-' + backup.createdAt.replace(/[:.]/g, '-') + '.json'
  writeFileSync(path(file), JSON.stringify(backup), { flag:'wx', mode:0o600, flush:true })
  return file
}

function apply(content, plan, onWrite) {
  const safety = saveSafetyCopy()
  const before = new Map(JSON.parse(readFileSync(path(safety), 'utf8')).files.map(file => [file.path, file]))
  need(plan.replace.every(rel => before.has(rel)), 'A file to replace is missing from the safety copy.', 409)
  // The board goes last, after the files it refers to.
  const changes = [...plan.add, ...plan.replace].sort((a, b) => Number(a === boardFile) - Number(b === boardFile))
  const done = [], created = []
  let current
  try {
    for (const rel of changes) {
      current = rel
      onWrite?.(rel, done.length)
      makeParents(rel, created)
      const old = stat(rel)
      writeAtomic(rel, content.get(rel), old ? old.mode & 0o777 : 0o600)
      done.push({ rel, mode:old && old.mode & 0o777 })
    }
  } catch (error) {
    const failed = []
    for (const { rel, mode } of done.reverse()) {
      try {
        if (before.has(rel)) writeAtomic(rel, Buffer.from(before.get(rel).data, 'base64'), mode)
        else unlinkSync(path(rel))
      } catch { failed.push(rel) }
    }
    for (const folder of created.reverse()) try { rmdirSync(path(folder)) } catch {}
    throw new BackupError('Restore failed while writing ' + current + ' (' + (error.code ?? error.message) + '). ' +
      (failed.length ? 'ROLLBACK INCOMPLETE for: ' + failed.join(', ') + '. Recover them from ' + safety + '.'
        : 'All changes were rolled back. Safety copy: ' + safety), 500)
  }
  return safety
}

// Dry run unless apply is set. Files absent from the backup are kept and listed.
export async function restore(file, { apply:write = false, port = 4317, onWrite } = {}) {
  const { content, ...summary } = readBackup(file)
  const running = await officeRunning(port) || liveLocks().length > 0
  if (!write) return { ...summary, ...planRestore(content), running }
  need(!running, 'The Office is running or a write lock is held. Stop it, then restore again.', 409)
  mkdirSync(path('office/board'), { recursive:true })
  return withLock('office/board/tasks.json', () => {
    const plan = planRestore(content)
    const safety = plan.add.length + plan.replace.length ? apply(content, plan, onWrite) : ''
    return { ...summary, ...plan, running, safety }
  })
}

export const backupName = date => 'office-backup-' + date.slice(0, 10) + '.json'

const help = `node scripts/backup.mjs
  create [FILE]           save one backup file (default: office/backups/)
  verify FILE             check a backup file without writing
  restore FILE            dry run: show what would change
  restore FILE --apply    restore with the Office stopped
A backup holds private conversations in plain text. See docs/BACKUP.md.`

const inside = (folder, file) => {
  const rel = relative(path(folder), file)
  return rel !== '' && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

async function main([command, name, flag, ...rest]) {
  need(!rest.length && (flag === undefined || command === 'restore' && flag === '--apply'), help)
  if (!command || command === '--help') return console.log(help)
  if (command === 'create') {
    need(!batchActive() || !await officeRunning(), 'A batch is running. Wait for it or stop it first.', 409)
    const { backup, skipped } = createBackup()
    let target = name && resolve(name)
    if (target) {
      need(!inside(privateDir, target) && !inside('projects', target), 'Save the backup outside the backed up folders.')
    } else {
      mkdirSync(path(safetyDir), { recursive:true, mode:0o700 })
      target = path(safetyDir + '/' + backupName(backup.createdAt))
      if (lstatSync(target, { throwIfNoEntry:false })) {
        target = path(safetyDir + '/office-backup-' + backup.createdAt.replace(/[:.]/g, '-') + '.json')
      }
    }
    try { writeFileSync(target, JSON.stringify(backup), { flag:'wx', mode:0o600, flush:true }) }
    catch (error) {
      need(error.code !== 'EEXIST', 'The file already exists: ' + target)
      throw error
    }
    console.log('Saved ' + backup.files.length + ' files to ' + target)
    console.log('It holds private conversations in plain text. Keep it somewhere safe.')
    if (skipped.length) console.log('Not included (links, hard links or non-portable names):\n  ' + skipped.join('\n  '))
    return
  }
  need(name && (command === 'verify' || command === 'restore'), help)
  if (command === 'verify') {
    const result = readBackup(resolve(name))
    return console.log(['Valid backup', 'Created: ' + result.createdAt, 'Files: ' + result.files + ' (' + result.bytes + ' bytes)',
      'Projects: ' + result.projects + (result.projects ? ' (' + result.projectIds.join(', ') + ')' : ''),
      'Tasks: ' + result.tasks].join('\n'))
  }
  const result = await restore(resolve(name), { apply:flag === '--apply' })
  const list = (label, rows) => console.log(label + ': ' + rows.length + rows.map(row => '\n  ' + row).join(''))
  console.log(flag === '--apply' ? 'Restore complete' : 'Dry run. Nothing was written.')
  console.log('Backup from ' + result.createdAt)
  list(flag === '--apply' ? 'Added' : 'Will add', result.add)
  list(flag === '--apply' ? 'Replaced' : 'Will replace', result.replace)
  console.log('Unchanged: ' + result.same.length)
  list('Kept (not in the backup, never deleted)', result.kept)
  if (result.safety) console.log('Safety copy of the previous data: ' + result.safety)
  if (flag !== '--apply') console.log(result.running
    ? 'The Office is running or a write lock is held. Stop it before using --apply.'
    : 'Run again with --apply to restore.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
}
