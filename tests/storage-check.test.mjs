import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

test('storage demo runs offline and leaves the JSON board unchanged', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const boardPath = resolve(root, 'office/board/tasks.json');
  const before = readFileSync(boardPath);
  const run = spawnSync(process.execPath, ['scripts/check-storage.mjs'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15_000
  });
  const after = readFileSync(boardPath);

  assert.equal(run.error, undefined, run.error?.message);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /^Storage demo: handoff passed \(2 tasks, 4 events\)\.\r?\n$/);
  assert.deepEqual(after, before);
});
