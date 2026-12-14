import { randomUUID } from 'node:crypto';
import { createTaskStore } from '../task-manager/store.mjs';
import { selectRoute } from '../model-router/select.mjs';
import { consumeGrant } from '../approvals/gate.mjs';
import { parseRequest, WorkerError } from '../providers/contract.mjs';
import { run } from '../providers/fake.mjs';

function persist(db, task, now, route, outcome, kind, usage) {
  const { id, project_id: project, lease_owner: runId, revision } = task;
  const done = outcome === 'succeeded';
  const status = done ? 'done' : 'waiting';
  const reason = done ? null : kind;
  db.exec('BEGIN IMMEDIATE');
  try {
    const at = now();
    if (!Number.isSafeInteger(at) || at < 0) throw new Error('Invalid lease clock');
    const change = db.prepare(`
      UPDATE tasks SET state = ?, reason = ?, result = ?, revision = revision + 1,
                       lease_owner = NULL, lease_until = NULL
      WHERE id = ? AND project_id = ? AND revision = ? AND state = 'doing'
        AND lease_owner = ? AND lease_until > ? AND owner_id = ? AND title = ?
    `).run(status, reason, done ? 'Verified simulation ' + runId : null,
      id, project, revision, runId, at, task.owner_id, task.title);
    if (change.changes !== 1) throw new Error('Lost task lease or stale revision');

    const record = db.prepare(`
      INSERT INTO runs(run_id, task_id, attempt, route, outcome, evidence, usage)
      SELECT ?, ?, COALESCE(MAX(attempt), 0) + 1, ?, ?, ?, ? FROM runs WHERE task_id = ?
    `).run(runId, id, route, outcome, JSON.stringify({ simulated: true, verified: done }),
      JSON.stringify(usage), id);
    const actor = kind === 'verified' || kind === 'verification.failed' ? 'verifier' : runId;
    const audit = db.prepare(`
      INSERT INTO events(project_id, task_id, kind, actor, detail) VALUES (?, ?, ?, ?, ?)
    `).run(project, id, kind, actor, JSON.stringify({ runId, revision: revision + 1 }));
    if (record.changes !== 1 || audit.changes !== 1) throw new Error('Incomplete run audit');
    db.exec('COMMIT');
    return { status, runId, reason };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

// Trusted coordinator input for one task. Only explicit null means ordinary
// work. Even approved operations are simulated locally, never dispatched.
export function tick(db, {
  projectId, taskId, routing, approval, verify, now = Date.now, leaseMs = 60_000,
  signal, elapsedMs = 0
}) {
  const store = createTaskStore(db, { now, leaseMs });
  if (![projectId, taskId].every(id => typeof id === 'string' && id.trim())) {
    return { status: 'idle' };
  }
  const ready = store.ready(projectId).find(row => row.id === taskId && row.project_id === projectId);
  if (!ready) return { status: 'idle' };

  const runId = randomUUID();
  const task = store.claim(taskId, runId, ready.revision);
  const pause = reason => {
    store.wait(taskId, runId, task.revision, reason);
    return { status: 'waiting', runId, reason };
  };
  if (task.project_id !== projectId || task.owner_id !== ready.owner_id || task.title !== ready.title) {
    throw new Error('Task changed during claim');
  }
  const { route, model, reason } = selectRoute(routing);
  if (route === 'waiting') return pause(reason);
  if (typeof verify !== 'function') return pause('missing_verifier');

  let request;
  try {
    request = parseRequest({
      projectId, taskId, runId, workspaceId: 'simulation', roleId: task.owner_id,
      route, model: model ?? 'script', goal: task.title, inputs: [], grants: [],
      timeoutMs: 5000, outputLimit: 4096
    });
  } catch (error) {
    if (!(error instanceof WorkerError)) throw error;
    return pause('invalid_request');
  }

  if (approval !== null) {
    const { grantId, operation, destination, ceiling, cost } = approval ?? {};
    if (signal?.aborted) return persist(db, task, now, route, 'cancelled', 'run.cancelled', {});
    const approved = consumeGrant(db, grantId, {
      actor: task.owner_id, projectId, operation, destination, ceiling, cost,
      revision: String(ready.revision), content: JSON.stringify([taskId, task.title])
    }, { now: () => {
      const at = now();
      const held = db.prepare(`SELECT 1 FROM tasks WHERE id = ? AND project_id = ?
        AND state = 'doing' AND revision = ? AND lease_owner = ? AND lease_until > ?`)
        .get(taskId, projectId, task.revision, runId, at);
      if (!held) throw new Error('Lost task lease before approval');
      return at;
    } });
    if (!approved) return pause('approval_required');
  }

  const start = now();
  if (!Number.isSafeInteger(start) || start < 0 || start >= task.lease_until) {
    throw new Error('Expired task lease');
  }
  let result;
  try {
    result = run(request, { signal, elapsedMs });
  } catch (error) {
    if (!(error instanceof WorkerError)) throw error;
    const outcome = error.code === 'CANCELLED' ? 'cancelled' : 'failed';
    return persist(db, task, now, route, outcome, 'run.' + outcome, {});
  }
  const usage = { ...result.usage };
  let verified = false;
  try {
    if (result.outcome === 'succeeded' && result.runId === runId) {
      const decision = verify(result, request);
      if (decision instanceof Promise) decision.catch(() => {});
      verified = decision === true;
    }
  } catch {
    // Verifier errors are failed checks. Keep exception text out of the audit.
  }
  if (signal?.aborted) return persist(db, task, now, route, 'cancelled', 'run.cancelled', usage);
  return persist(db, task, now, route, verified ? 'succeeded' : 'failed',
    verified ? 'verified' : 'verification.failed', usage);
}
