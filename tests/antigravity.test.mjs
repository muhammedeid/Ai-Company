import test from "node:test";
import assert from "node:assert/strict";
import { runAntigravity } from "../packages/providers/antigravity.mjs";

const request = (overrides = {}) => ({
  runId: "run-1",
  projectId: "project-1",
  taskId: "task-1",
  workspaceId: "workspace-1",
  roleId: "developer",
  route: "google-route",
  model: "gemini-3-pro",
  goal: "Summarize the provided input.",
  inputs: [],
  grants: ["read"],
  timeoutMs: 5000,
  outputLimit: 4096,
  ...overrides,
});
const capability = (overrides = {}) => ({
  source: "fixture",
  cliStatus: "available",
  modelId: "gemini-3-pro",
  quota: "available",
  paidFallback: false,
  ...overrides,
});
const stdout = JSON.stringify({
  kind: "antigravity-result",
  modelId: "gemini-3-pro",
  result: "Done.",
  usage: { input_tokens: 9, output_tokens: 4, cost_usd: 77 },
});

test("uses only the injected runner with fixed arguments and stdin goal", async () => {
  let invocation;
  const result = await runAntigravity(request(), {
    capability: capability(),
    run: async (call) => {
      invocation = call;
      return { exitCode: 0, stdout };
    },
  });
  assert.equal(invocation.command, "agy");
  assert.deepEqual(invocation.args, [
    "-p", "--output-format", "json", "--model", "gemini-3-pro",
  ]);
  assert.equal(invocation.stdin, "Summarize the provided input.");
  assert.equal(invocation.timeoutMs, 5000);
  assert.equal(invocation.outputLimit, 4096);
  assert.deepEqual(result, {
    status: "completed",
    runId: "run-1",
    text: "Done.",
    usage: { inputTokens: 9, outputTokens: 4, cost: "unknown" },
  });
});

test("desktop presence alone does not confirm CLI availability", async () => {
  let called = false;
  const result = await runAntigravity(request(), {
    capability: { desktopInstalled: true },
    run: async () => { called = true; return { exitCode: 0, stdout }; },
  });
  assert.deepEqual(result, { status: "waiting", reason: "cli-capability-unconfirmed" });
  assert.equal(called, false);
});

test("waits for exact model, available quota, and disabled paid fallback", async () => {
  let called = false;
  const run = async () => { called = true; return { exitCode: 0, stdout }; };
  for (const [caps, reason] of [
    [capability({ cliStatus: "missing" }), "cli-unavailable"],
    [capability({ modelId: "other-model" }), "model-unconfirmed"],
    [capability({ quota: "exhausted" }), "quota-unavailable"],
    [capability({ paidFallback: true }), "paid-fallback-disabled"],
    [capability({ paidFallback: undefined }), "paid-fallback-unconfirmed"],
  ]) {
    assert.deepEqual(await runAntigravity(request(), { run, capability: caps }),
      { status: "waiting", reason });
  }
  assert.equal(called, false);
});

test("waits on malformed, mismatched, or oversized fixture output", async () => {
  for (const output of [
    "not json",
    JSON.stringify({ kind: "other", modelId: "gemini-3-pro", result: "private" }),
    JSON.stringify({ kind: "antigravity-result", modelId: "different", result: "private" }),
    JSON.stringify({ kind: "antigravity-result", modelId: "gemini-3-pro", result: " " }),
    "x".repeat(5000),
  ]) {
    const result = await runAntigravity(request(), {
      capability: capability(),
      run: async () => ({ exitCode: 0, stdout: output }),
    });
    assert.deepEqual(result, { status: "waiting", reason: "malformed-output" });
    assert.equal(JSON.stringify(result).includes("private"), false);
  }
});

test("handles cancellation and deadline without exposing process errors", async () => {
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(await runAntigravity(request(), {
    capability: capability(),
    signal: controller.signal,
    run: async () => ({ exitCode: 0, stdout }),
  }), { status: "waiting", reason: "cancelled" });

  assert.deepEqual(await runAntigravity(request({ timeoutMs: 5 }), {
    capability: capability(),
    run: async ({ signal }) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ exitCode: 1, stdout: "secret" }));
    }),
  }), { status: "waiting", reason: "timeout" });

  const failed = await runAntigravity(request(), {
    capability: capability(),
    run: async () => { throw new Error("private path token"); },
  });
  assert.deepEqual(failed, { status: "waiting", reason: "cli-unavailable" });
  assert.equal(JSON.stringify(failed).includes("private"), false);
});
