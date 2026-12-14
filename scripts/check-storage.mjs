import assert from 'node:assert/strict';
import { openStore } from '../packages/storage/open.mjs';
import { importBoard, exportBoard } from '../packages/storage/import.mjs';
import { createTaskStore } from '../packages/task-manager/store.mjs';

const snapshot = {
  version: 1,
  projects: [{ id: 'handoff-demo', brief: 'Exercise an offline task handoff.' }],
  tasks: [
    { id: 'T001', project: 'handoff-demo', owner: 'devops-engineer', title: 'Prepare demo', after: [], status: 'todo' },
    { id: 'T002', project: 'handoff-demo', owner: 'qa-engineer', title: 'Verify demo', after: ['T001'], status: 'todo' }
  ]
};

const db = openStore();
try {
  const imported = importBoard(db, snapshot);
  assert.deepEqual(exportBoard(db), imported);
  assert.deepEqual(imported, snapshot);

  let time = 1_000;
  const store = createTaskStore(db, { now: () => time, maxConcurrent: 2, leaseMs: 30_000 });
  assert.deepEqual(store.ready('handoff-demo').map(task => task.id), ['T001']);
  const first = store.claim('T001', 'run-demo-1', 1);
  assert.equal(first.state, 'doing');
  assert.throws(() => store.claim('T001', 'run-demo-2', 1), /revision is stale|unavailable/);
  assert.deepEqual(store.ready('handoff-demo'), []);

  const finishedFirst = store.finish('T001', 'run-demo-1', first.revision, 'Prepared and handed off.');
  assert.equal(finishedFirst.result, 'Prepared and handed off.');
  assert.deepEqual(store.ready('handoff-demo').map(task => task.id), ['T002']);

  const second = store.claim('T002', 'run-demo-3', 1);
  const finishedSecond = store.finish('T002', 'run-demo-3', second.revision, 'Checks passed.');
  assert.equal(finishedSecond.result, 'Checks passed.');
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 4);
  assert.equal(db.prepare("SELECT count(*) AS n FROM tasks WHERE state = 'done'").get().n, 2);
  console.log('Storage demo: handoff passed (2 tasks, 4 events).');
} finally {
  db.close();
}
