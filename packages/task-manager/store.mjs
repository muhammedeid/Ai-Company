import { company, line } from '../../scripts/common.mjs';

const columns = 'id, project_id, owner_id, state, title, reason, result, revision, lease_owner, lease_until, position';

export function createTaskStore(db, {
  now = Date.now,
  maxConcurrent = company().maxConcurrentTasks,
  leaseMs = 60_000
} = {}) {
  if (typeof now !== 'function') throw new TypeError('now must be a function');
  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) throw new TypeError('maxConcurrent must be a positive integer');
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 1) throw new TypeError('leaseMs must be a positive integer');

  const clock = () => {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(value + leaseMs)) {
      throw new TypeError('now() must return valid integer milliseconds');
    }
    return value;
  };
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  };
  const rev = value => {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('Expected revision must be a positive integer');
    return value;
  };
  const workerId = value => {
    const id = line(value, 'Worker', 200);
    if (db.prepare('SELECT 1 FROM employees WHERE id = ?').get(id)) {
      throw new Error('Worker must be a run ID, not an assigned role');
    }
    return id;
  };
  const getTask = id => {
    const row = db.prepare('SELECT ' + columns + ' FROM tasks WHERE id = ?').get(id);
    if (!row) throw new Error('Task not found');
    return row;
  };
  const activeCount = at => db.prepare(
    "SELECT count(*) AS n FROM tasks WHERE state = 'doing' AND (lease_until IS NULL OR lease_until > ?)"
  ).get(at).n;
  const updated = (id, result, kind, actor) => {
    if (result.changes !== 1) throw new Error('Task is unavailable or revision is stale');
    const row = getTask(id);
    db.prepare('INSERT INTO events (project_id, task_id, kind, actor, detail) VALUES (?, ?, ?, ?, ?)').run(
      row.project_id, row.id, kind, actor, JSON.stringify({ revision: row.revision })
    );
    return row;
  };

  function ready(projectId) {
    if (projectId !== undefined && (typeof projectId !== 'string' || !projectId.trim())) {
      throw new TypeError('projectId must be nonblank');
    }
    const at = clock();
    if (activeCount(at) >= maxConcurrent) return [];
    return db.prepare(`
      SELECT ${columns} FROM tasks t
      WHERE (? IS NULL OR t.project_id = ?)
        AND (t.state = 'todo' OR (t.state = 'doing' AND t.lease_until IS NOT NULL AND t.lease_until <= ?))
        AND EXISTS (SELECT 1 FROM employees e WHERE e.id = t.owner_id AND e.active = 1)
        AND NOT EXISTS (
          SELECT 1 FROM dependencies d JOIN tasks p
            ON p.project_id = d.project_id AND p.id = d.parent_id
          WHERE d.project_id = t.project_id AND d.task_id = t.id AND p.state <> 'done'
        )
      ORDER BY t.position, t.id
    `).all(projectId ?? null, projectId ?? null, at);
  }

  function claim(id, worker, expectedRevision) {
    const actor = workerId(worker), expected = rev(expectedRevision);
    return transaction(() => {
      const at = clock(), current = getTask(id);
      if (current.revision !== expected) throw new Error('Task revision is stale');
      const reclaim = current.state === 'doing' && current.lease_until !== null && current.lease_until <= at;
      if (current.state !== 'todo' && !reclaim) throw new Error('Task is unavailable');
      if (activeCount(at) >= maxConcurrent) throw new Error('Concurrency limit reached');
      const result = db.prepare(`
        UPDATE tasks SET state = 'doing', lease_owner = ?, lease_until = ?, revision = revision + 1
        WHERE id = ? AND revision = ?
          AND (state = 'todo' OR (state = 'doing' AND lease_until IS NOT NULL AND lease_until <= ?))
          AND EXISTS (SELECT 1 FROM employees e WHERE e.id = tasks.owner_id AND e.active = 1)
          AND NOT EXISTS (
            SELECT 1 FROM dependencies d JOIN tasks p ON p.project_id = d.project_id AND p.id = d.parent_id
            WHERE d.project_id = tasks.project_id AND d.task_id = tasks.id AND p.state <> 'done'
          )
      `).run(actor, at + leaseMs, id, expected, at);
      return updated(id, result, reclaim ? 'reclaimed' : 'claimed', actor);
    });
  }

  function wait(id, worker, expectedRevision, reason) {
    const actor = workerId(worker), expected = rev(expectedRevision), note = line(reason, 'Waiting reason');
    return transaction(() => {
      const at = clock();
      const result = db.prepare(`
        UPDATE tasks SET state = 'waiting', reason = ?, lease_owner = NULL, lease_until = NULL, revision = revision + 1
        WHERE id = ? AND state = 'doing' AND lease_owner = ? AND lease_until > ? AND revision = ?
      `).run(note, id, actor, at, expected);
      return updated(id, result, 'waiting', actor);
    });
  }

  function finish(id, worker, expectedRevision, resultText) {
    const actor = workerId(worker), expected = rev(expectedRevision), evidence = line(resultText, 'Result', 350);
    return transaction(() => {
      const at = clock();
      const result = db.prepare(`
        UPDATE tasks SET state = 'done', result = ?, lease_owner = NULL, lease_until = NULL, revision = revision + 1
        WHERE id = ? AND state = 'doing' AND lease_owner = ? AND lease_until > ? AND revision = ?
      `).run(evidence, id, actor, at, expected);
      return updated(id, result, 'finished', actor);
    });
  }

  function resume(id, actorValue, expectedRevision) {
    const actor = workerId(actorValue), expected = rev(expectedRevision);
    return transaction(() => {
      clock();
      const result = db.prepare(`
        UPDATE tasks SET state = 'todo', reason = NULL, revision = revision + 1
        WHERE id = ? AND state = 'waiting' AND revision = ?
      `).run(id, expected);
      return updated(id, result, 'resumed', actor);
    });
  }

  return { ready, claim, wait, finish, resume };
}
