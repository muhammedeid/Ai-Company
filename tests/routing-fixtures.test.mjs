import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fixturePath = new URL("./fixtures/routing.json", import.meta.url);
const { schemaVersion, fixtures } = JSON.parse(readFileSync(fixturePath, "utf8"));

const routes = new Set([
  "google-fast",
  "google-plan",
  "instinct",
  "claude-standard",
  "claude-opus",
  "script",
  "waiting"
]);
const categories = new Set([
  "documentation",
  "backend_change",
  "failed_test",
  "data_boundary",
  "architecture_decision"
]);
const risks = new Set(["low", "medium", "high"]);
const safeTools = new Set(["none", "read_repository"]);
const forbiddenPromptPatterns = [
  /\b(?:sk|ghp|github_pat|AKIA)[-_][A-Za-z0-9_-]{12,}\b/i,
  /\b(?:password|secret|access[_ -]?token)\s*[:=]\s*\S+/i,
  /\b(?:https?:\/\/|www\.)/i,
  /\b(?:real|production) customer (?:data|records)\b/i
];

test("routing fixtures have a valid, unique schema", () => {
  assert.equal(schemaVersion, 1);
  assert.equal(fixtures.length, 5);
  const ids = new Set();

  for (const fixture of fixtures) {
    assert.equal(typeof fixture.id, "string");
    assert.match(fixture.id, /^route-[a-z0-9-]+-001$/);
    assert.equal(ids.has(fixture.id), false, `duplicate fixture id: ${fixture.id}`);
    ids.add(fixture.id);

    assert.ok(categories.has(fixture.category), `unknown category: ${fixture.category}`);
    assert.ok(routes.has(fixture.expectedRoute), `unknown route: ${fixture.expectedRoute}`);
    assert.ok(risks.has(fixture.risk), `unknown risk: ${fixture.risk}`);
    assert.equal(typeof fixture.prompt, "string");
    assert.ok(fixture.prompt.trim().length >= 30);
    assert.equal(typeof fixture.passRule, "string");
    assert.ok(fixture.passRule.trim().length >= 20);
    assert.ok(Array.isArray(fixture.allowedTools));
    assert.ok(fixture.allowedTools.length > 0);
    assert.ok(fixture.allowedTools.every((tool) => safeTools.has(tool)));
    assert.ok(Number.isInteger(fixture.inputLimitTokens));
    assert.ok(fixture.inputLimitTokens > 0 && fixture.inputLimitTokens <= 4000);
  }
});

test("prompts and tools remain synthetic and offline-safe", () => {
  for (const fixture of fixtures) {
    for (const pattern of forbiddenPromptPatterns) {
      assert.doesNotMatch(fixture.prompt, pattern, `unsafe prompt in ${fixture.id}`);
    }
    assert.ok(
      fixture.prompt.toLowerCase().includes("synthetic"),
      `prompt must be explicitly synthetic: ${fixture.id}`
    );
    assert.ok(
      fixture.allowedTools.every((tool) => tool === "none" || tool === "read_repository"),
      `unexpected tool permission in ${fixture.id}`
    );
  }
});

test("the benchmark covers all requested routing situations", () => {
  const covered = new Set(fixtures.map((fixture) => fixture.category));
  assert.deepEqual(covered, categories);

  const boundary = fixtures.find((fixture) => fixture.category === "data_boundary");
  assert.equal(boundary.risk, "high");
  assert.equal(boundary.expectedRoute, "waiting");
  assert.deepEqual(boundary.allowedTools, ["none"]);
});
