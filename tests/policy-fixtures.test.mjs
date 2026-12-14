import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = new URL('./fixtures/approval-cases.json', import.meta.url);
const fixture = JSON.parse(readFileSync(file, 'utf8'));

test('every protected operation has a missing-grant denial', () => {
  assert.deepEqual([...fixture.denyWithoutGrant].sort(), [
    'create-pr', 'create-work-item', 'delete', 'deploy', 'expand-privileges',
    'git-write', 'merge', 'publish', 'share', 'spend'
  ]);
});

test('each denial isolates one change from the approved request', () => {
  const { request, now, expiry, policyRevision, cases } = fixture;
  assert.ok(Date.parse(now) < Date.parse(expiry));
  assert.equal(request.cost, request.ceiling);
  assert.equal(request.ceiling, 0);
  assert.ok(fixture.denyWithoutGrant.includes(request.operation));
  const covered = [];
  for (const row of cases) {
    const keys = Object.keys(row.patch ?? {});
    if (row.now !== undefined) {
      assert.ok(Date.parse(row.now) >= Date.parse(expiry));
      keys.push(row.now === expiry ? 'boundary' : 'expired');
    }
    if (row.policyRevision !== undefined) {
      assert.ok(row.policyRevision > policyRevision);
      keys.push('policy');
    }
    if (!keys.length) {
      assert.deepEqual(row.expect, [true, false]);
      covered.push('replay');
      continue;
    }
    assert.equal(keys.length, 1, row.name);
    assert.deepEqual(row.expect, [false], row.name);
    const [key] = keys;
    if (row.patch) assert.notEqual(row.patch[key], request[key]);
    if (key === 'operation') assert.ok(fixture.denyWithoutGrant.includes(row.patch.operation));
    if (key === 'ceiling') assert.ok(row.patch.ceiling > request.ceiling);
    if (key === 'cost' && row.patch.cost === null) covered.push('unknown');
    else {
      if (key === 'cost') assert.ok(row.patch.cost > request.ceiling);
      covered.push(key);
    }
  }
  assert.deepEqual(covered.sort(), [
    'actor', 'boundary', 'ceiling', 'content', 'cost', 'destination', 'expired',
    'operation', 'policy', 'projectId', 'replay', 'revision', 'unknown'
  ]);
});
