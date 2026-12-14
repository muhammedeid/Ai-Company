import { isDeepStrictEqual } from 'node:util';

// One synthetic profile. Compare complete JSON records so extra mounts,
// options or inherited environment settings cannot extend the allowlist.
const profile = {
  mode: 'simulation',
  checkout: 'fixture-a',
  mounts: [{ source: 'fixture-a/brief.txt', target: 'input/brief.txt', mode: 'ro', type: 'file' }],
  outbound: 'deny',
  credentials: 'none',
  inheritEnv: false,
  tools: ['read'],
  evidence: {
    isolatedCheckout: true,
    linksAbsent: true,
    networkBlocked: true,
    cleanEnvironment: true,
    deadlineEnforced: true
  }
};

export function preflight(plan) {
  if (!plan || Object.getPrototypeOf(plan) !== Object.prototype) return false;
  const { timeoutMs, ...policy } = plan;
  return Object.hasOwn(plan, 'timeoutMs') && Number.isSafeInteger(timeoutMs) &&
    timeoutMs > 0 && timeoutMs <= 5000 && isDeepStrictEqual(policy, profile);
}

// No process or timer. A harness supplies elapsed time at simulated completion.
// Terminal outcomes are latched even if a later completion reports success.
export function startDrill(plan, { signal } = {}) {
  const allowed = preflight(plan);
  const limit = allowed ? plan.timeoutMs : 0;
  let state = allowed ? 'pending' : 'waiting';
  function status() {
    if (state === 'pending' && signal?.aborted) state = 'cancelled';
    return state;
  }
  function complete(elapsedMs) {
    if (status() !== 'pending') return state;
    if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) state = 'failed';
    else state = elapsedMs >= limit ? 'timeout' : 'succeeded';
    return state;
  }
  return Object.freeze({ status, complete });
}
