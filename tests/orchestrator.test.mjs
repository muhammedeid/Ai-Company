import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../packages/storage/open.mjs';
import { approvalDigest } from '../packages/approvals/gate.mjs';
import { tick } from '../packages/orchestrator/tick.mjs';

const routing = {
  fixture: { id: 'route-backend-change-001', category: 'backend_change', risk: 'medium',
    allowedTools: ['read_repository'], inputLimitTokens: 3000 },
  approved: true, destinationAllowed: true, checkoutAllowed: true, toolsAllowed: true,
  deterministic: true, activeTasks: 0, retries: 0
};
const approval = { grantId: 'g', operation: 'publish', destination: 'demo', ceiling: 0, cost: 0 };
const options = {
  projectId: 'alpha', taskId: 'T001', routing, approval: null, now: () => 1000,
  verify: (result, request) => result.runId === request.runId &&
    result.summary === `Fake runner completed task ${request.taskId}.`
};

function seed(t, filename) {
  const db = openStore(filename);
  if (t) t.after(() => db.close());
  db.exec(`
    INSERT INTO companies(id, display_name) VALUES ('c', 'Demo');
    INSERT INTO projects(id, company_id, brief, isolation_policy) VALUES ('alpha','c','Demo','local');
    INSERT INTO employees(id, route) VALUES ('backend-developer','instinct');
    INSERT INTO tasks(id, project_id, owner_id, state, title) VALUES
      ('T001','alpha','backend-developer','todo','First'),
      ('T002','alpha','backend-developer','todo','Second');
    INSERT INTO dependencies(project_id, task_id, parent_id) VALUES ('alpha','T002','T001');
  `);
  return db;
}

function grant(db) {
  const digest = approvalDigest({ revision: '1', content: JSON.stringify(['T001', 'First']), ceiling: 0 });
  db.prepare(`INSERT INTO grants(id, actor, project_id, destination, operation, digest, expiry, policy_revision)
    VALUES ('g','backend-developer','alpha','demo','publish',?,'2030-01-01T00:00:00.000Z',1)`).run(digest);
}

const task = db => db.prepare("SELECT * FROM tasks WHERE id = 'T001'").get();
const runs = db => db.prepare('SELECT * FROM runs ORDER BY task_id').all();
const verified = db => db.prepare("SELECT task_id FROM events WHERE kind = 'verified' AND actor = 'verifier' ORDER BY sequence")
  .all().map(row => row.task_id);

test('dependencies unlock after verification and reopening never repeats a completed task', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tick-'));
  const file = join(dir, 'store.sqlite');
  let db = seed(null, file);
  try {
    const second = { ...options, taskId: 'T002' };
    assert.equal(tick(db, second).status, 'idle');
    const first = tick(db, options);
    assert.equal(first.status, 'done');
    assert.ok(task(db).result);
    assert.equal(task(db).lease_owner, null);
    assert.deepEqual(verified(db), ['T001']);
    db.close();
    db = openStore(file);
    assert.equal(tick(db, options).status, 'idle');
    const next = tick(db, second);
    assert.equal(next.status, 'done');
    assert.notEqual(first.runId, next.runId);
    assert.equal(tick(db, second).status, 'idle');
    assert.deepEqual(runs(db).map(r => [r.task_id, r.run_id, r.outcome]), [
      ['T001', first.runId, 'succeeded'], ['T002', next.runId, 'succeeded']
    ]);
    assert.deepEqual(verified(db), ['T001', 'T002']);
  } finally {
    db.close();
    unlinkSync(file);
    rmdirSync(dir);
  }
});

for (const scenario of ['missing intent', 'missing grant', 'changed content', 'denied route']) {
  test(scenario + ' prevents execution', t => {
    const db = seed(t);
    const verify = t.mock.fn(() => true);
    const input = { ...options, approval, verify };
    if (scenario === 'missing intent') delete input.approval;
    if (scenario === 'changed content' || scenario === 'denied route') grant(db);
    if (scenario === 'changed content') db.exec("UPDATE tasks SET title = 'Changed' WHERE id = 'T001'");
    if (scenario === 'denied route') input.routing = { ...routing, toolsAllowed: false };
    assert.equal(tick(db, input).status, 'waiting');
    assert.equal(verify.mock.callCount(), 0);
    assert.deepEqual(runs(db), []);
    assert.deepEqual(db.prepare('SELECT id FROM grants WHERE consumed_at IS NOT NULL').all(), []);
    assert.equal(task(db).result, null);
  });
}

test('matching approval consumed once before verification', t => {
  const db = seed(t);
  grant(db);
  const verify = () => Boolean(db.prepare("SELECT consumed_at FROM grants WHERE id = 'g'").get().consumed_at);
  assert.equal(tick(db, { ...options, approval, verify }).status, 'done');
  assert.equal(db.prepare("SELECT count(*) AS n FROM events WHERE kind = 'grant.consumed'").get().n, 1);
});

test('failed verification blocks the dependent task', t => {
  const db = seed(t);
  assert.equal(tick(db, { ...options, verify: () => false }).status, 'waiting');
  assert.equal(task(db).state, 'waiting');
  assert.equal(task(db).result, null);
  assert.equal(runs(db)[0].outcome, 'failed');
  assert.equal(db.prepare("SELECT actor FROM events WHERE kind = 'verification.failed'").get().actor, 'verifier');
  assert.equal(tick(db, { ...options, taskId: 'T002' }).status, 'idle');
});

for (const [name, extra, outcome] of [
  ['timeout', { elapsedMs: 5000 }, 'failed'], ['cancellation', { signal: AbortSignal.abort() }, 'cancelled']
]) {
  test(name + ' stops before verification', t => {
    const db = seed(t);
    const verify = t.mock.fn(() => true);
    assert.equal(tick(db, { ...options, ...extra, verify }).status, 'waiting');
    assert.equal(verify.mock.callCount(), 0);
    assert.equal(runs(db)[0].outcome, outcome);
    assert.equal(task(db).result, null);
  });
}

test('lease expiry during verification fences the result', t => {
  const db = seed(t);
  let at = 1000;
  const verify = () => { at += 60000; return true; };
  assert.throws(() => tick(db, { ...options, now: () => at, verify }), /lease/i);
  assert.equal(task(db).result, null);
  assert.deepEqual(runs(db), []);
  assert.deepEqual(verified(db), []);
});

test('verification audit failure rolls back run and task completion', t => {
  const db = seed(t);
  db.exec(`CREATE TRIGGER reject_verified BEFORE INSERT ON events WHEN NEW.kind = 'verified'
    BEGIN SELECT RAISE(ABORT, 'audit failure'); END`);
  assert.throws(() => tick(db, options), /audit failure/);
  assert.equal(task(db).result, null);
  assert.deepEqual(runs(db), []);
  assert.deepEqual(verified(db), []);
});

test('cancellation before protected work leaves consent unused', t => {
  const db = seed(t);
  grant(db);
  const verify = t.mock.fn(() => true);
  assert.equal(tick(db, { ...options, approval, verify, signal: AbortSignal.abort() }).status, 'waiting');
  assert.equal(verify.mock.callCount(), 0);
  assert.equal(db.prepare("SELECT consumed_at FROM grants WHERE id = 'g'").get().consumed_at, null);
  assert.equal(db.prepare("SELECT count(*) AS n FROM events WHERE kind = 'grant.consumed'").get().n, 0);
  assert.equal(runs(db)[0].outcome, 'cancelled');
});

test('cancellation during verification overrides a passing verdict', t => {
  const db = seed(t);
  const controller = new AbortController();
  const verify = () => { controller.abort(); return true; };
  assert.equal(tick(db, { ...options, verify, signal: controller.signal }).status, 'waiting');
  assert.equal(task(db).state, 'waiting');
  assert.equal(task(db).result, null);
  assert.equal(runs(db)[0].outcome, 'cancelled');
  assert.deepEqual(verified(db), []);
});
