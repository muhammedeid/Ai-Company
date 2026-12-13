import test from "node:test";
import assert from "node:assert/strict";
import { validateRoutes } from "../packages/providers/config.mjs";

const sample = {
  instinct: {
    runner: "opencode",
    model: null,
    selection: "Owner-selected lightweight Instinct model in OpenCode",
  },
  "google-fast": { runner: "antigravity", model: "Gemini 4 Hydrogen" },
  "claude-standard": { runner: "claude", model: "sonnet" },
};

test("classifies sample routes and leaves Instinct unconfigured", () => {
  assert.deepEqual(validateRoutes(sample), [
    { id: "instinct", status: "unconfigured" },
    { id: "google-fast", status: "configured", model: "Gemini 4 Hydrogen" },
    { id: "claude-standard", status: "configured", model: "sonnet" },
  ]);
});

test("requires an explicit provider/model for OpenCode", () => {
  assert.deepEqual(validateRoutes({
    selected: { runner: "opencode", model: "fixture/instinct" },
  }), [{ id: "selected", status: "configured", model: "fixture/instinct" }]);
  for (const model of ["instinct", "/model", "provider/", "a/b/c"]) {
    assert.equal(validateRoutes({ x: { runner: "opencode", model } })[0].status, "invalid");
  }
});

test("accepts named Claude and Gemini labels", () => {
  assert.deepEqual(validateRoutes({
    claude: { runner: "claude", model: "sonnet" },
    gemini: { runner: "antigravity", model: "Gemini 4 Hydrogen" },
  }).map(({ status }) => status), ["configured", "configured"]);
});

test("rejects malformed model and selection strings", () => {
  for (const model of ["", " sonnet", "sonnet ", "sonnet\nsecret", "x".repeat(81), "bad\0name"]) {
    assert.equal(validateRoutes({ x: { runner: "claude", model } })[0].status, "invalid");
  }
  for (const selection of ["", " selected", "x".repeat(121), "one\ntwo"]) {
    assert.equal(validateRoutes({ x: { runner: "opencode", model: null, selection } })[0].status, "invalid");
  }
});

test("rejects unknown runners, credentials, unsupported fields, and nonplain objects", () => {
  for (const route of [
    { runner: "unknown", model: "x" },
    { runner: "claude", model: "sonnet", token: "secret-value" },
    { runner: "claude", model: "sonnet", apiKey: "secret-value" },
    Object.assign(Object.create({ inherited: true }), { runner: "claude", model: "sonnet" }),
    Object.defineProperty({ runner: "claude", model: "sonnet" }, "extra", {
      value: true, enumerable: false,
    }),
  ]) {
    const result = validateRoutes({ route });
    assert.deepEqual(result, [{ id: "route", status: "invalid" }]);
    assert.equal(JSON.stringify(result).includes("secret-value"), false);
  }
  assert.deepEqual(validateRoutes(Object.create(null)), []);
});

test("does not inherit a model", () => {
  const route = Object.assign(Object.create({ model: "inherited" }), { runner: "claude" });
  assert.deepEqual(validateRoutes({ route }), [{ id: "route", status: "invalid" }]);
});

test("handles malformed top-level input", () => {
  assert.deepEqual(validateRoutes(null), []);
  assert.deepEqual(validateRoutes([]), []);
});
