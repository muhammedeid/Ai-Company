import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate, openStore } from '../packages/storage/open.mjs';

function fixture() {
  const db = openStore();
  db.exec(`
    INSERT INTO companies (id, display_name) VALUES ('co', 'Original');
    INSERT INTO employees (id, route) VALUES ('owner', 'route');
    INSERT INTO projects (id, company_id, brief, template, isolation_policy, position)
      VALUES ('p', 'co', 'brief', 'template', 'isolated', 1);
    INSERT INTO tasks (id, project_id, owner_id, state, title, position) VALUES
      ('a', 'p', 'owner', 'todo', 'A', 1),
      ('b', 'p', 'owner', 'todo', 'B', 2),
      ('c', 'p', 'owner', 'todo', 'C', 3);
  `);
  return db;
}

test('migration is repeatable, enables foreign keys and guards versions', () => {
  const db = openStore();
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
  assert.strictEqual(migrate(db), db);
  db.close();

  const future = new DatabaseSync(':memory:');
  future.exec('PRAGMA user_version = 99');
  assert.throws(() => migrate(future), /newer than supported/);
  future.close();
});

test('failed migration rolls back its DDL and version', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE tasks (dummy INTEGER)');
  assert.throws(() => migrate(db), /no such column|already exists/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
  assert.equal(db.prepare(`SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name = 'companies'`).get().n, 0);
  db.close();
});

test('foreign keys, duplicate edges, self edges and cross-project edges fail', () => {
  const db = fixture();
  assert.throws(() => db.prepare(`INSERT INTO projects (id, company_id, brief, template, isolation_policy) VALUES ('orphan', 'missing', '', '', '')`).run(), /FOREIGN KEY/);
  db.prepare(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'b', 'a')`).run();
  assert.throws(() => db.prepare(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'b', 'a')`).run(), /UNIQUE|PRIMARY KEY/);
  assert.throws(() => db.prepare(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'a', 'a')`).run(), /CHECK|dependency cycle/);
  db.exec(`INSERT INTO projects (id, company_id, brief, template, isolation_policy) VALUES ('p2', 'co', '', '', '');
          INSERT INTO tasks (id, project_id, owner_id, state, title) VALUES ('other', 'p2', 'owner', 'todo', 'Other')`);
  assert.throws(() => db.prepare(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'b', 'other')`).run(), /FOREIGN KEY/);
  assert.throws(() => db.prepare(`INSERT INTO events (project_id, task_id, kind, actor) VALUES ('p', 'other', 'bad', 'owner')`).run(), /FOREIGN KEY/);
  db.close();
});

test('task state fields and leases are constrained', () => {
  const db = fixture();
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title) VALUES ('bad', 'p', 'owner', 'unknown', 'x')`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title) VALUES ('bad', 'p', 'owner', 'waiting', 'x')`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title, reason) VALUES ('bad', 'p', 'owner', 'todo', 'x', 'reason')`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title, result) VALUES ('bad', 'p', 'owner', 'done', 'x', '')`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title, lease_owner, lease_until) VALUES ('bad', 'p', 'owner', 'todo', 'x', 'owner', 10)`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO tasks (id, project_id, owner_id, state, title, lease_owner, lease_until) VALUES ('bad', 'p', 'owner', 'doing', 'x', 'owner', 'not-a-number')`), /CHECK/);
  db.close();
});

test('dependency cycles are rejected on insert and update', () => {
  const db = fixture();
  db.exec(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'b', 'a');
          INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'c', 'b')`);
  assert.throws(() => db.exec(`INSERT INTO dependencies (project_id, task_id, parent_id) VALUES ('p', 'a', 'c')`), /dependency cycle/);
  assert.throws(() => db.exec(`UPDATE dependencies SET parent_id = 'c' WHERE task_id = 'b'`), /dependency cycle/);
  db.close();
});

test('company rename preserves project and event history', () => {
  const db = fixture();
  db.prepare(`INSERT INTO events (project_id, task_id, kind, actor, detail) VALUES ('p', 'a', 'created', 'owner', '{}')`).run();
  db.prepare(`UPDATE companies SET display_name = ? WHERE id = ?`).run('Renamed', 'co');
  assert.equal(db.prepare('SELECT display_name FROM companies WHERE id = ?').get('co').display_name, 'Renamed');
  assert.equal(db.prepare('SELECT count(*) AS n FROM projects WHERE company_id = ?').get('co').n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM events WHERE project_id = ?').get('p').n, 1);
  db.close();
});
