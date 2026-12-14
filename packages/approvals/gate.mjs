import { createHash } from 'node:crypto';

const operations = new Set([
  'share', 'publish', 'create-work-item', 'git-write', 'create-pr',
  'merge', 'deploy', 'delete', 'expand-privileges', 'spend'
]);
const text = value => typeof value === 'string' && value.trim().length > 0 &&
  !value.includes('\0') && value.isWellFormed();
const units = value => Number.isSafeInteger(value) && value >= 0;

export function approvalDigest({ revision, content, ceiling }) {
  if (!text(revision) || !text(content) || !units(ceiling)) {
    throw new TypeError('Invalid approval terms');
  }
  return createHash('sha256').update(JSON.stringify([revision, content, ceiling])).digest('hex');
}

// The coordinator supplies authenticated identity, exact dispatch data and clock.
// No external action occurs here. Storage errors propagate to stop dispatch.
export function consumeGrant(db, grantId, request, { now = Date.now } = {}) {
  const { actor, projectId, destination, operation, revision, content, ceiling, cost } = request ?? {};
  if (![grantId, actor, projectId, destination, revision, content].every(text) ||
      !operations.has(operation) || !units(cost) || !units(ceiling) || cost > ceiling) return false;
  const digest = approvalDigest({ revision, content, ceiling });

  db.exec('BEGIN IMMEDIATE');
  try {
    const grant = db.prepare('SELECT expiry FROM grants WHERE id = ? AND typeof(expiry) = \'text\' AND instr(expiry, char(0)) = 0').get(grantId);
    const expiry = Date.parse(grant?.expiry);
    const at = now();
    if (!Number.isFinite(expiry) || new Date(expiry).toISOString() !== grant.expiry ||
        !units(at) || at >= expiry) {
      db.exec('ROLLBACK');
      return false;
    }
    const stamp = new Date(at).toISOString();
    const update = db.prepare(`
      UPDATE grants SET consumed_at = ?
      WHERE id = ? AND actor = ? AND project_id = ? AND destination = ?
        AND operation = ? AND digest = ? AND expiry = ? AND consumed_at IS NULL
        AND policy_revision = (
          SELECT c.policy_revision FROM companies c JOIN projects p ON p.company_id = c.id
          WHERE p.id = grants.project_id AND typeof(c.policy_revision) = 'integer'
        )
    `).run(stamp, grantId, actor, projectId, destination, operation, digest, grant.expiry);
    if (update.changes !== 1) {
      db.exec('ROLLBACK');
      return false;
    }
    const event = db.prepare(`
      INSERT INTO events(project_id, actor, kind, occurred_at, detail)
      VALUES (?, ?, 'grant.consumed', ?, ?)
    `).run(projectId, actor, stamp, JSON.stringify({ grantId, operation }));
    if (event.changes !== 1) throw new Error('Missing grant event');
    db.exec('COMMIT');
    return true;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}
