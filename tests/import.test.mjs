import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../packages/storage/open.mjs';
import { exportBoard, importBoard } from '../packages/storage/import.mjs';

const fixture = () => ({
  version: 1,
  projects: [{ id: 'alpha', template: 'api', brief: 'Build the API.' }, { id: 'beta', brief: 'Review the API.' }],
  tasks: [
    { id: 'T001', project: 'alpha', owner: 'backend-developer', title: 'Implement API', after: [], status: 'waiting', reason: 'Need the contract.' },
    { id: 'P001', project: 'beta', owner: 'backend-developer', title: 'Review', after: [], status: 'done', result: 'Reviewed successfully.' },
    { id: 'T002', project: 'alpha', owner: 'qa-engineer', title: 'Test API', after: ['T001'], status: 'todo' },
    { id: 'P002', project: 'beta', owner: 'qa-engineer', title: 'Manual check', after: ['P001'], status: 'doing' },
    { id: 'T003', project: 'alpha', owner: 'backend-developer', title: 'Final check', after: ['T002', 'T001'], status: 'todo' }
  ]
});
const counts = db => Object.fromEntries(['companies','employees','projects','tasks','dependencies']
  .map(table => [table, db.prepare('SELECT count(*) AS n FROM ' + table).get().n]));

test('round-trips interleaved order and repeats as a no-op', () => {
  const db = openStore();
  const input = fixture();
  const first = importBoard(db, input);
  const before = counts(db);
  assert.deepEqual(input, first);
  assert.deepEqual(first, exportBoard(db));
  assert.deepEqual(importBoard(db, input), first);
  assert.deepEqual(counts(db), before);
  assert.deepEqual(first.tasks.map(t => t.id), ['T001','P001','T002','P002','T003']);
  assert.deepEqual(first.tasks[4].after, ['T002','T001']);
  assert.equal(db.prepare('SELECT count(*) AS n FROM employees').get().n, 14);
  assert.equal(db.prepare("SELECT manager_id FROM employees WHERE id = 'cto'").get().manager_id, null);
  assert.equal(db.prepare("SELECT lease_owner FROM tasks WHERE id = 'P002'").get().lease_owner, null);
  db.close();
});

test('conflicting input is rejected without overwriting current data', () => {
  const db = openStore();
  const input = fixture();
  const original = importBoard(db, input);
  const conflict = structuredClone(input);
  conflict.projects[0].brief = 'Different brief.';
  assert.throws(() => importBoard(db, conflict), /conflicts/);
  assert.deepEqual(exportBoard(db), original);
  db.close();
});

test('invalid edge and unknown fields leave storage untouched', () => {
  const db = openStore();
  const invalid = fixture();
  invalid.tasks[2].after = ['P001'];
  assert.throws(() => importBoard(db, invalid), /same project/);
  assert.deepEqual(counts(db), { companies: 0, employees: 0, projects: 0, tasks: 0, dependencies: 0 });
  const extra = fixture();
  extra.extra = true;
  assert.throws(() => importBoard(db, extra), /Unexpected board fields/);
  db.close();
});

test('SQL failure after earlier inserts rolls back the complete import', () => {
  const db = openStore();
  db.exec("CREATE TRIGGER fail_project_import BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT, 'injected SQL failure'); END");
  assert.throws(() => importBoard(db, fixture()), /injected SQL failure/);
  assert.deepEqual(counts(db), { companies: 0, employees: 0, projects: 0, tasks: 0, dependencies: 0 });
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  db.close();
});
