import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { openStore } from '../packages/storage/open.mjs';
import { importBoard } from '../packages/storage/import.mjs';
import { createTaskStore } from '../packages/task-manager/store.mjs';

const snapshot = () => ({
  version: 1,
  projects: [{ id: 'alpha', brief: 'Task claim fixture.' }, { id: 'beta', brief: 'Second project fixture.' }],
  tasks: [
    { id: 'T001', project: 'alpha', owner: 'backend-developer', title: 'First task', after: [], status: 'todo' },
    { id: 'T002', project: 'alpha', owner: 'qa-engineer', title: 'Depends on first', after: ['T001'], status: 'todo' },
    { id: 'T003', project: 'beta', owner: 'backend-developer', title: 'Independent task', after: [], status: 'todo' },
    { id: 'T004', project: 'alpha', owner: 'qa-engineer', title: 'Already active', after: [], status: 'doing' },
    { id: 'T005', project: 'alpha', owner: 'frontend-developer', title: 'Inactive owner', after: [], status: 'todo' }
  ]
});

function seededStore(options = {}) {
  const db = openStore();
  importBoard(db, snapshot());
  db.prepare("UPDATE employees SET active = 0 WHERE id = 'frontend-developer'").run();
  return { db, store: createTaskStore(db, options) };
}

function events(db, taskId) {
  return db.prepare('SELECT kind, actor FROM events WHERE task_id = ? ORDER BY sequence').all(taskId);
}

test('ready blocks dependencies and inactive owners and enforces global concurrency', () => {
  const { db, store } = seededStore({ maxConcurrent: 2, now: () => 100 });
  assert.deepEqual(store.ready('alpha').map(task => task.id), ['T001']);
  assert.deepEqual(store.ready().map(task => task.id), ['T001', 'T003']);
  // T002 is dependency-blocked, T005 has an inactive owner, and T004 is already doing.
  assert.throws(() => store.claim('T002', 'worker-a', 1), /unavailable|stale/i);
  assert.throws(() => store.claim('T005', 'worker-a', 1), /unavailable|stale/i);
  assert.throws(() => store.claim('T004', 'worker-a', 1), /unavailable|stale/i);

  store.claim('T001', 'worker-a', 1);
  // T004 already occupies one of the two global slots.
  assert.deepEqual(store.ready(), []);
  assert.throws(() => store.claim('T003', 'worker-b', 1), /concurrency limit/i);
  db.close();
});

test('claim rejects stale revisions and allows reclaim after lease expiry', () => {
  let now = 1_000;
  const { db, store } = seededStore({ now: () => now, leaseMs: 50 });
  const claimed = store.claim('T001', 'worker-a', 1);
  assert.equal(claimed.state, 'doing');
  assert.equal(claimed.revision, 2);
  assert.equal(claimed.lease_owner, 'worker-a');
  assert.equal(claimed.lease_until, 1_050);
  assert.throws(() => store.claim('T001', 'worker-b', 1), /unavailable|stale/i);

  now = 1_050;
  assert.throws(() => store.finish('T001', 'worker-a', 2, 'Too late'), /unavailable|stale/i);
  assert.ok(store.ready().some(task => task.id === 'T001'));
  const reclaimed = store.claim('T001', 'worker-b', 2);
  assert.equal(reclaimed.revision, 3);
  assert.equal(reclaimed.lease_owner, 'worker-b');
  assert.deepEqual(events(db, 'T001').map(event => event.kind), ['claimed', 'reclaimed']);
  assert.deepEqual(events(db, 'T001').map(event => event.actor), ['worker-a', 'worker-b']);
  db.close();
});

test('wait requires the owning run, then resume clears the wait and increments revision', () => {
  const { db, store } = seededStore({ now: () => 200 });
  const claimed = store.claim('T001', 'worker-a', 1);
  assert.throws(() => store.wait('T001', 'worker-b', claimed.revision, 'Blocked'), /unavailable|stale/i);
  const waiting = store.wait('T001', 'worker-a', claimed.revision, 'Need a dependency');
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.revision, 3);
  assert.equal(waiting.reason, 'Need a dependency');
  assert.equal(waiting.lease_owner, null);
  assert.throws(() => store.resume('T001', 'operator', 2), /stale|revision/i);
  const resumed = store.resume('T001', 'operator', waiting.revision);
  assert.equal(resumed.state, 'todo');
  assert.equal(resumed.revision, 4);
  assert.equal(resumed.reason, null);
  assert.deepEqual(events(db, 'T001').map(event => event.kind), ['claimed', 'waiting', 'resumed']);
  db.close();
});

test('finish is owner checked, releases dependencies, and cannot complete twice', () => {
  const { db, store } = seededStore({ maxConcurrent: 2, now: () => 500 });
  const claimed = store.claim('T001', 'worker-a', 1);
  assert.throws(() => store.finish('T001', 'worker-b', claimed.revision, 'Done'), /unavailable|stale/i);
  const finished = store.finish('T001', 'worker-a', claimed.revision, 'Verified output');
  assert.equal(finished.state, 'done');
  assert.equal(finished.revision, 3);
  assert.equal(finished.result, 'Verified output');
  assert.equal(finished.lease_owner, null);
  assert.deepEqual(store.ready('alpha').map(task => task.id), ['T002']);
  assert.throws(() => store.finish('T001', 'worker-a', finished.revision, 'Again'), /unavailable|stale/i);
  assert.deepEqual(events(db, 'T001').map(event => event.kind), ['claimed', 'finished']);
  db.close();
});

test('task transition and audit event roll back together if event insertion fails', () => {
  const { db, store } = seededStore({ now: () => 900 });
  db.exec("CREATE TRIGGER reject_claim_event BEFORE INSERT ON events WHEN NEW.kind = 'claimed' BEGIN SELECT RAISE(ABORT, 'injected event failure'); END");
  assert.throws(() => store.claim('T001', 'worker-a', 1), /injected event failure/);
  const row = db.prepare("SELECT state, revision, lease_owner, lease_until FROM tasks WHERE id = 'T001'").get();
  assert.deepEqual({ ...row }, { state: 'todo', revision: 1, lease_owner: null, lease_until: null });
  assert.deepEqual(events(db, 'T001'), []);
  db.close();
});

test('two SQLite connections racing on one revision yield exactly one claim', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'ai-company-claim-'));
  const filename = join(directory, 'race.sqlite');
  const db = openStore(filename);
  importBoard(db, snapshot());
  db.close();

  const shared = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const workerSource = `
    const { parentPort, workerData } = require('node:worker_threads');
    (async () => {
      const [{ createTaskStore }, { openStore }] = await Promise.all([
        import(workerData.storeUrl), import(workerData.openUrl)
      ]);
      const db = openStore(workerData.filename);
      const store = createTaskStore(db, { now: () => 1234 });
      const barrier = new Int32Array(workerData.shared);
      try {
        if (Atomics.add(barrier, 0, 1) === 1) Atomics.notify(barrier, 0);
        if (Atomics.wait(barrier, 0, 1, 10000) === 'timed-out') throw new Error('Peer did not reach barrier');
        const task = store.claim('T001', workerData.worker, 1);
        parentPort.postMessage({ ok: true, task });
      } catch (error) {
        parentPort.postMessage({ ok: false, error: error.message });
      } finally {
        db.close();
      }
    })().catch(error => parentPort.postMessage({ fatal: error.message }));
  `;
  const run = worker => new Promise((resolve, reject) => {
    const thread = new Worker(workerSource, {
      eval: true,
      workerData: {
        filename,
        worker,
        shared,
        storeUrl: new URL('../packages/task-manager/store.mjs', import.meta.url).href,
        openUrl: new URL('../packages/storage/open.mjs', import.meta.url).href
      }
    });
    let outcome;
    thread.on('message', message => { outcome = message; });
    thread.on('error', reject);
    thread.on('exit', code => {
      if (code !== 0 || !outcome || outcome.fatal) reject(new Error(outcome?.fatal || 'Claim worker failed'));
      else resolve(outcome);
    });
  });

  try {
    const outcomes = await Promise.all([run('worker-a'), run('worker-b')]);
    assert.equal(outcomes.filter(outcome => outcome.ok).length, 1);
    assert.equal(outcomes.filter(outcome => !outcome.ok).length, 1);
    const loser = outcomes.find(outcome => !outcome.ok);
    assert.match(loser.error, /unavailable|stale/i);
    const check = openStore(filename);
    const row = check.prepare("SELECT state, revision, lease_owner FROM tasks WHERE id = 'T001'").get();
    assert.equal(row.state, 'doing');
    assert.equal(row.revision, 2);
    assert.ok(['worker-a', 'worker-b'].includes(row.lease_owner));
    assert.deepEqual(events(check, 'T001').map(event => event.kind), ['claimed']);
    check.close();
  } finally {
    unlinkSync(filename);
    rmdirSync(directory);
  }
});
