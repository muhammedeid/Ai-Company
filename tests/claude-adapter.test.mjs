import test from "node:test";
import assert from "node:assert/strict";
import { runClaude } from "../packages/providers/claude.mjs";

const request = (overrides = {}) => ({
  runId: "run-1",
  projectId: "project-1",
  taskId: "task-1",
  workspaceId: "workspace-1",
  roleId: "developer",
  route: "claude-route",
  model: "sonnet",
  goal: "Summarize the provided input.",
  inputs: [],
  grants: ["read"],
  timeoutMs: 5000,
  outputLimit: 4096,
  ...overrides,
});
const capability = (overrides = {}) => ({
  status: "selectable",
  model: "sonnet",
  login: "known",
  quota: "available",
  paidFallback: false,
  ...overrides,
});
const stdout = JSON.stringify({
  type: "result",
  result: "Done.",
  usage: { input_tokens: 12, output_tokens: 7, cost_usd: 123 },
});

test("passes only model arguments and sends the goal on stdin", async () => {
  let invocation;
  const result = await runClaude(request(), {
    capability: capability(),
    run: async (call) => {
      invocation = call;
      return { exitCode: 0, stdout };
    },
  });
  assert.deepEqual(invocation.args, ["-p", "--output-format", "json", "--model", "sonnet"]);
  assert.equal(invocation.command, "claude");
  assert.equal(invocation.stdin, "Summarize the provided input.");
  assert.equal(invocation.outputLimit, 4096);
  assert.equal(invocation.timeoutMs, 5000);
  assert.deepEqual(result, {
    status: "completed",
    runId: "run-1",
    text: "Done.",
    usage: { inputTokens: 12, outputTokens: 7, cost: "unknown" },
  });
});

test("parks unsupported aliases and capability gaps without running", async () => {
  let called = false;
  const run = async () => { called = true; return { exitCode: 0, stdout }; };
  assert.deepEqual(await runClaude(request({ model: "opus-latest" }), {
    run, capability: capability({ model: "opus-latest" }),
  }), { status: "waiting", reason: "unsupported-model" });
  assert.deepEqual(await runClaude(request(), {
    run, capability: capability({ status: "unknown" }),
  }), { status: "waiting", reason: "not-selectable" });
  assert.deepEqual(await runClaude(request(), {
    run, capability: capability({ login: "unknown" }),
  }), { status: "waiting", reason: "login-unknown" });
  assert.deepEqual(await runClaude(request(), {
    run, capability: capability({ quota: "exhausted" }),
  }), { status: "waiting", reason: "quota-unavailable" });
  assert.deepEqual(await runClaude(request(), {
    run, capability: capability({ paidFallback: undefined }),
  }), { status: "waiting", reason: "paid-fallback-unconfirmed" });
  assert.deepEqual(await runClaude(request(), {
    run, capability: capability({ paidFallback: "false" }),
  }), { status: "waiting", reason: "paid-fallback-unconfirmed" });
  assert.equal(called, false);
});

test("refuses paid fallback", async () => {
  let called = false;
  const result = await runClaude(request(), {
    capability: capability({ paidFallback: true }),
    run: async () => { called = true; return { exitCode: 0, stdout }; },
  });
  assert.deepEqual(result, { status: "waiting", reason: "paid-fallback-disabled" });
  assert.equal(called, false);
});

test("returns sanitized failures for nonzero or malformed output", async () => {
  const nonzero = await runClaude(request(), {
    capability: capability(),
    run: async () => ({ exitCode: 1, stdout: "token=secret" }),
  });
  assert.deepEqual(nonzero, { status: "failure", code: "execution-failed" });
  const malformed = await runClaude(request(), {
    capability: capability(),
    run: async () => ({ exitCode: 0, stdout: "secret raw error" }),
  });
  assert.deepEqual(malformed, { status: "failure", code: "INVALID_OUTPUT" });
  assert.equal(JSON.stringify([nonzero, malformed]).includes("secret"), false);
});

test("rejects error-shaped and blank final payloads", async () => {
  for (const payload of [
    { is_error: true, result: "secret payload" },
    { subtype: "error_during_execution", result: "secret payload" },
    { result: "  " },
  ]) {
    const result = await runClaude(request(), {
      capability: capability(),
      run: async () => ({ exitCode: 0, stdout: JSON.stringify(payload) }),
    });
    assert.deepEqual(result, { status: "failure", code: "INVALID_OUTPUT" });
    assert.equal(JSON.stringify(result).includes("secret"), false);
  }
});

test("enforces output cap and maps missing CLI safely", async () => {
  const large = await runClaude(request({ outputLimit: 20 }), {
    capability: capability(),
    run: async () => ({ exitCode: 0, stdout }),
  });
  assert.deepEqual(large, { status: "failure", code: "OUTPUT_LIMIT" });
  const serializedCap = await runClaude(request({ outputLimit: 60 }), {
    capability: capability(),
    run: async () => ({ exitCode: 0, stdout: JSON.stringify({ result: "ok" }) }),
  });
  assert.deepEqual(serializedCap, { status: "failure", code: "OUTPUT_LIMIT" });
  const missing = await runClaude(request(), {
    capability: capability(),
    run: async () => { throw { code: "ENOENT", message: "private path" }; },
  });
  assert.deepEqual(missing, { status: "failure", code: "MISSING_CLI" });
});

test("honors cancellation and deadline signals", async () => {
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(await runClaude(request(), {
    capability: capability(),
    signal: controller.signal,
    run: async () => ({ exitCode: 0, stdout }),
  }), { status: "failure", code: "CANCELLED" });

  const timeout = await runClaude(request({ timeoutMs: 5 }), {
    capability: capability(),
    run: async ({ signal }) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ exitCode: 1, stdout: "" }));
    }),
  });
  assert.deepEqual(timeout, { status: "failure", code: "TIMEOUT" });
});
