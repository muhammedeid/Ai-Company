import test from 'node:test';
import assert from 'node:assert/strict';
import { preflight, startDrill } from '../deployment/worker/preflight.mjs';

const mount = { source: 'fixture-a/brief.txt', target: 'input/brief.txt', mode: 'ro', type: 'file' };
const plan = {
  mode: 'simulation', checkout: 'fixture-a', mounts: [mount],
  credentials: 'none', inheritEnv: false, outbound: 'deny', tools: ['read'], timeoutMs: 5000,
  evidence: {
    isolatedCheckout: true, linksAbsent: true, networkBlocked: true,
    cleanEnvironment: true, deadlineEnforced: true
  }
};

function reject(patch) {
  const input = { ...plan, ...patch };
  assert.equal(preflight(input), false);
  assert.equal(startDrill(input).complete(1), 'waiting');
}

test('only the isolated read simulation can finish', () => {
  assert.equal(preflight(plan), true);
  assert.equal(startDrill(plan).complete(4999), 'succeeded');
  reject({ mode: 'live' });
  reject({ checkout: 'fixture-b' });
  reject({ outbound: 'allow' });
  reject({ credentials: 'shared' });
  reject({ inheritEnv: true });
  reject({ tools: ['read', 'shell'] });
  reject({ env: {} });
  reject({ mounts: [] });
  reject({ mounts: [mount, { source: '/', target: 'host', mode: 'rw' }] });
  reject({ mounts: [{ ...mount, mode: 'rw' }] });
});

test('reject escapes and links on either side of the mount', () => {
  for (const path of ['/', '../brief.txt', 'input/../../brief.txt', '..\\brief.txt',
    'C:\\host', 'C:relative', '\\\\server\\share', 'input/brief.txt:stream']) {
    reject({ checkout: path });
    reject({ mounts: [{ ...mount, source: path }] });
    reject({ mounts: [{ ...mount, target: path }] });
  }
  for (const type of ['symlink', 'junction', 'hardlink']) reject({ mounts: [{ ...mount, type }] });
});

test('each evidence field is required and affirmative', () => {
  reject({ evidence: undefined });
  for (const key of Object.keys(plan.evidence)) {
    const { [key]: omitted, ...rest } = plan.evidence;
    reject({ evidence: rest });
    reject({ evidence: { ...rest, [key]: false } });
  }
});

test('deadline cannot be extended or reversed', () => {
  for (const timeoutMs of [undefined, 0, -1, 1.5, '10', 5001]) reject({ timeoutMs });
  const input = { ...plan, timeoutMs: 10 };
  const drill = startDrill(input);
  input.timeoutMs = 5000;
  assert.equal(drill.complete(10), 'timeout');
  assert.equal(drill.complete(1), 'timeout');
  assert.equal(startDrill(plan).complete(-1), 'failed');
});

test('abort before or during the drill prevents late success', () => {
  assert.equal(startDrill(plan, { signal: AbortSignal.abort() }).complete(1), 'cancelled');
  const controller = new AbortController();
  const drill = startDrill(plan, { signal: controller.signal });
  assert.equal(drill.status(), 'pending');
  controller.abort();
  assert.equal(drill.complete(1), 'cancelled');
  assert.equal(drill.status(), 'cancelled');
});
