import { API_LIMITS, BackupError, backupName, createBackup, encodedLimit, inspect } from '../../../scripts/backup.mjs'

// Create and verify only. The API never writes restored files.
export function registerBackup(app, { check, busy }) {
  app.get('/v1/backup', (_req, reply) => {
    // A batch writes deliveries and journals. Wait until it stops.
    check(!busy(), 409)
    let result
    try { result = createBackup(API_LIMITS) }
    catch (error) {
      if (!(error instanceof BackupError)) throw error
      check(false, error.statusCode)
    }
    reply.header('Content-Type', 'application/json; charset=utf-8')
    reply.header('Content-Disposition', 'attachment; filename="' + backupName(result.backup.createdAt) + '"')
    reply.header('X-Backup-Skipped', String(result.skipped.length))
    return reply.send(JSON.stringify(result.backup))
  })
  // Authentication runs in onRequest, before this larger body is read.
  app.post('/v1/backup/verify', { bodyLimit:encodedLimit(API_LIMITS) }, req => {
    let result
    // Return counts only. Never echo contents, names or validation details.
    try { result = inspect(req.body, API_LIMITS) }
    catch (error) { check(false, error.statusCode === 413 ? 413 : 400) }
    const { createdAt, files, bytes, projects, tasks } = result
    return { createdAt, files, bytes, projects, tasks }
  })
}
