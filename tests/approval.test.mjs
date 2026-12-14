import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../packages/storage/open.mjs';
import { approvalDigest, consumeGrant } from '../packages/approvals/gate.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/approval-cases.json', import.meta.url)));
const { request, expiry, policyRevision } = fixture;
const clock = { now: () => Date.parse(fixture.now) };

function seed(db, terms = request) {
  db.prepare("INSERT INTO companies VALUES ('c', 'Demo', ?)").run(policyRevision);
  for (const project of [request.projectId, 'project-b']) {
    db.prepare(`INSERT INTO projects(id, company_id, brief, isolation_policy)
                VALUES (?, 'c', 'Demo', 'local')`).run(project);
  }
  db.prepare(`INSERT INTO grants(id, actor, project_id, destination, operation, digest, expiry, policy_revision)
              VALUES ('g', ?, ?, ?, ?, ?, ?, ?)`).run(
    terms.actor, terms.projectId, terms.destination, terms.operation, approvalDigest(terms), expiry, policyRevision
  );
}

function check(db, allowed) {
  const events = db.prepare('SELECT * FROM events').all();
  assert.equal(db.prepare('SELECT consumed_at FROM grants').get().consumed_at, allowed ? fixture.now : null);
  assert.equal(events.length, allowed ? 1 : 0);
  if (allowed) {
    assert.equal(events[0].kind, 'grant.consumed');
    assert.equal(events[0].actor, request.actor);
    assert.equal(events[0].project_id, request.projectId);
    assert.deepEqual(JSON.parse(events[0].detail), { grantId: 'g', operation: request.operation });
  }
}

for (const row of fixture.cases) {
  test(row.name, t => {
    const db = openStore();
    t.after(() => db.close());
    seed(db);
    db.prepare('UPDATE companies SET policy_revision = ?').run(row.policyRevision ?? policyRevision);
    const now = () => Date.parse(row.now ?? fixture.now);
    const results = row.expect.map(() => consumeGrant(db, 'g', { ...request, ...row.patch }, { now }));
    assert.deepEqual(results, row.expect);
    check(db, results.includes(true));
  });
}

test('all protected operations require consent', t => {
  const db = openStore();
  t.after(() => db.close());
  seed(db);
  for (const operation of fixture.denyWithoutGrant) {
    assert.equal(consumeGrant(db, 'missing', { ...request, operation }, clock), false);
  }
  check(db, false);
});

test('validate terms even when a matching grant exists', t => {
  const db = openStore();
  t.after(() => db.close());
  const terms = { ...request, operation: 'spend', ceiling: 5, cost: 4 };
  seed(db, terms);
  assert.equal(approvalDigest(terms), createHash('sha256').update('["rev-a","+alpha",5]').digest('hex'));
  for (const cost of [-1, 0.1, '0', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, undefined]) {
    assert.equal(consumeGrant(db, 'g', { ...terms, cost }, clock), false);
  }
  assert.equal(consumeGrant(db, 'g', { ...terms, actor: terms.actor + '\0' }, clock), false);
  db.exec("UPDATE grants SET operation = 'unknown'");
  assert.equal(consumeGrant(db, 'g', { ...terms, operation: 'unknown' }, clock), false);
  db.exec("UPDATE grants SET operation = 'spend', expiry = '2030-01-01T00:01:00Z'");
  assert.equal(consumeGrant(db, 'g', terms, clock), false);
  check(db, false);
  db.prepare('UPDATE grants SET expiry = ?').run(expiry);
  assert.equal(consumeGrant(db, 'g', terms, clock), true);
});

test('event failure rolls back consumption', t => {
  const db = openStore();
  t.after(() => db.close());
  seed(db);
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'audit failure'); END");
  assert.throws(() => consumeGrant(db, 'g', request, clock), /audit failure/);
  check(db, false);
  db.exec('DROP TRIGGER fail');
  assert.equal(consumeGrant(db, 'g', request, clock), true);
});

test('another connection cannot replay a grant', () => {
  const dir = mkdtempSync(join(tmpdir(), 'approval-'));
  const file = join(dir, 'store.sqlite');
  const first = openStore(file);
  const second = openStore(file);
  try {
    seed(first);
    assert.equal(consumeGrant(first, 'g', request, clock), true);
    assert.equal(consumeGrant(second, 'g', request, clock), false);
    check(second, true);
  } finally {
    first.close();
    second.close();
    unlinkSync(file);
    rmdirSync(dir);
  }
});
