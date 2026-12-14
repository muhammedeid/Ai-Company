import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('offline simulation verifies two handoffs and pauses before deployment without changing the board', () => {
  const root = new URL('../', import.meta.url);
  const board = new URL('office/board/tasks.json', root);
  const before = readFileSync(board);
  const run = spawnSync(process.execPath, ['scripts/simulate.mjs'], {
    cwd: root, encoding: 'utf8', timeout: 15000
  });
  assert.deepEqual(readFileSync(board), before);
  assert.equal(run.status, 0, run.error?.message ?? run.stderr);
  const lines = run.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 4);
  assert.match(lines[0], /Simulation only .* No provider calls or live project data/);
  assert.match(lines[1], /T001 .* backend-developer .* done .* Verifier confirmed/);
  assert.match(lines[2], /T002 .* qa-engineer .* done .* Verifier confirmed/);
  assert.match(lines[3], /T003 .* devops-engineer .* waiting .* Deployment approval required\. No deployment run\./);
});
