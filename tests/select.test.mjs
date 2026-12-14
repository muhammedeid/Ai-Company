import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { selectRoute } from "../packages/model-router/select.mjs";

const { fixtures } = JSON.parse(readFileSync(new URL("./fixtures/routing.json", import.meta.url), "utf8"));
const docs = fixtures.find(f => f.category === "documentation");

function request(fixture = docs) {
  return {
    fixture, destinationAllowed: true, checkoutAllowed: true, toolsAllowed: true,
    approved: true, activeTasks: 0, retries: 0, deterministic: false,
    candidates: ["claude-opus", "instinct", "google-plan", "google-fast", "claude-standard"]
      .map(route => ({
        route, model: "offline-" + route, enabled: true, access: true, approved: true,
        extraCost: 0, quotaRemaining: 1, passedFixtures: [fixture.id]
      }))
  };
}

function waits(input) {
  const result = selectRoute(input);
  assert.equal(result.route, "waiting");
  assert.ok(result.reason?.length);
  assert.equal("model" in result, false);
}

for (const fixture of fixtures) {
  test(fixture.id, () => {
    const input = request(fixture);
    if (fixture.expectedRoute === "waiting") {
      waits(input);
      waits({ ...input, deterministic: true });
    } else {
      const expected = { route: fixture.expectedRoute, model: "offline-" + fixture.expectedRoute };
      assert.deepEqual(selectRoute(input), expected);
      input.candidates.reverse();
      assert.deepEqual(selectRoute(input), expected);
    }
  });
}

test("scripts take precedence only after all policy gates", () => {
  const input = { ...request(), deterministic: true };
  assert.deepEqual(selectRoute(input), { route: "script" });
  for (const field of ["destinationAllowed", "checkoutAllowed", "toolsAllowed", "approved"]) {
    for (const value of [false, undefined, "true"]) waits({ ...input, [field]: value });
  }
});

test("do not switch destinations when the preferred route is unavailable", () => {
  for (const change of [
    { enabled: false }, { access: undefined }, { access: false }, { approved: false },
    { model: null }, { model: " " }, { quotaRemaining: 0 }, { quotaRemaining: Infinity },
    { passedFixtures: ["another-fixture"] }, { passedFixtures: undefined },
    ...[undefined, null, "0", NaN, -1, 0.01].map(extraCost => ({ extraCost }))
  ]) {
    const input = request();
    Object.assign(input.candidates.find(c => c.route === "google-fast"), change);
    waits(input);
  }
});

test("concurrency and retry counts must be bounded and retries safe", () => {
  const input = { ...request(), activeTasks: 1, retries: 2, retrySafe: true };
  assert.equal(selectRoute(input).route, "google-fast");
  for (const value of [undefined, -1, 0.5, "1", 3]) {
    waits({ ...input, retries: value });
    waits({ ...input, activeTasks: value });
  }
  waits({ ...input, activeTasks: 2 });
  waits({ ...input, retrySafe: undefined });
  waits({ ...input, retries: 1, retrySafe: false });
});

test("missing context, unknown work and ambiguous models wait", () => {
  const input = request();
  waits(null);
  waits({});
  waits({ ...input, fixture: { ...docs, category: "unknown" } });
  waits({ ...input, fixture: { ...docs, risk: "high" } });
  waits({ ...input, candidates: [] });
  waits({ ...input, deterministic: undefined });
  const candidate = input.candidates.find(c => c.route === "google-fast");
  waits({ ...input, candidates: [candidate, { ...candidate, model: "other" }] });
});
