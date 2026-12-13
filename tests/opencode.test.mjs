import test from "node:test";
import assert from "node:assert/strict";
import { inspectOpenCode, inspectWrapper } from "../packages/providers/opencode.mjs";

test("finds the explicitly selected OpenCode model", async () => {
  const calls = [];
  const result = await inspectOpenCode({
    providerId: "instinct-tg",
    run: async (args) => {
      calls.push(args);
      return { stdout: JSON.stringify([{ id: "instinct-tg/instinct" }]), exitCode: 0 };
    },
  });
  assert.deepEqual(calls, [["models"]]);
  assert.deepEqual(result, { status: "selectable", model: "instinct-tg/instinct" });
});

test("distinguishes missing CLI, restricted config, unknown model, and selectable", async () => {
  assert.deepEqual(await inspectOpenCode({
    providerId: "instinct-tg", run: async () => { throw { code: "ENOENT" }; },
  }), { status: "missing-cli" });
  for (const code of ["EACCES", "EPERM", "EEXIST"]) {
    assert.deepEqual(await inspectOpenCode({
      providerId: "instinct-tg", run: async () => { throw { code, message: "secret" }; },
    }), { status: "config-denied" });
  }
  assert.deepEqual(await inspectOpenCode({
    providerId: "instinct-tg", run: async () => ({ stdout: '[{"id":"other/model"}]' }),
  }), { status: "unknown-model" });
  assert.deepEqual(await inspectOpenCode({
    providerId: "instinct-tg", run: async () => ({ stdout: "" }),
  }), { status: "model-missing" });
  assert.deepEqual(await inspectOpenCode({
    providerId: "instinct-tg", run: async () => ({ stdout: "not parseable" }),
  }), { status: "unknown-model" });
});

test("does not expose raw errors and requires an explicit provider ID", async () => {
  const result = await inspectOpenCode({
    providerId: "instinct-tg",
    run: async () => { throw new Error("token=secret-value"); },
  });
  assert.deepEqual(result, { status: "unavailable" });
  assert.equal(JSON.stringify(result).includes("secret-value"), false);
  assert.deepEqual(await inspectOpenCode({ run: async () => "instinct-tg/instinct" }),
    { status: "invalid-request" });
  assert.deepEqual(await inspectOpenCode({ providerId: "--help", run: async () => "" }),
    { status: "invalid-request" });
});

test("checks only the two fixture wrapper GET paths", async () => {
  const calls = [];
  const fetchFixture = async (path, options) => {
    calls.push([path, options]);
    return path === "/health"
      ? { status: 200, json: async () => ({ status: "ok" }) }
      : { status: 200, json: async () => ({ object: "list", data: [{ id: "instinct" }] }) };
  };
  assert.deepEqual(await inspectWrapper(fetchFixture),
    { status: "selectable", model: "instinct" });
  assert.deepEqual(calls, [
    ["/health", { method: "GET" }],
    ["/v1/models", { method: "GET" }],
  ]);
});

test("handles wrapper auth failures without exposing response bodies", async () => {
  const result = await inspectWrapper(async () => ({
    status: 401, body: { token: "secret-value" },
  }));
  assert.deepEqual(result, { status: "health-access-denied" });
  assert.equal(JSON.stringify(result).includes("secret-value"), false);
});

test("does not probe models when wrapper health is not confirmed", async () => {
  const paths = [];
  const result = await inspectWrapper(async (path) => {
    paths.push(path);
    return { status: 200, json: async () => ({ status: "down" }) };
  });
  assert.deepEqual(paths, ["/health"]);
  assert.deepEqual(result, { status: "unhealthy" });
});
