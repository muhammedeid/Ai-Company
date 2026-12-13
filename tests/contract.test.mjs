import test from "node:test";
import assert from "node:assert/strict";
import { parseRequest, WorkerError } from "../packages/providers/contract.mjs";
import { run } from "../packages/providers/fake.mjs";

function request(overrides = {}) {
  return {
    runId: "run-001",
    projectId: "project-001",
    taskId: "task-001",
    workspaceId: "workspace-001",
    roleId: "backend-developer",
    route: "fake",
    model: "deterministic",
    goal: "Inspect a synthetic example and report the result.",
    inputs: ["src/example.mjs", "tests/example.test.mjs"],
    grants: ["read", "edit", "test"],
    timeoutMs: 1000,
    outputLimit: 4096,
    ...overrides
  };
}

function errorCode(fn, code) {
  assert.throws(fn, (error) => error instanceof WorkerError && error.code === code);
}

test("parses valid requests and preserves opaque IDs", () => {
  const parsed = parseRequest(request());
  assert.equal(parsed.runId, "run-001");
  assert.equal(parsed.workspaceId, "workspace-001");
  assert.deepEqual(parsed.inputs, ["src/example.mjs", "tests/example.test.mjs"]);
  assert.ok(Object.isFrozen(parsed));
});

test("accepts supported provider model identifiers and labels", () => {
  assert.equal(parseRequest(request({ model: "instinct-tg/instinct" })).model, "instinct-tg/instinct");
  assert.equal(parseRequest(request({ model: "Gemini 4 Hydrogen" })).model, "Gemini 4 Hydrogen");
});

test("rejects malformed and flag-like model values without echoing input", () => {
  for (const model of ["--dangerous", "-x", "provider/--flag", "model\nname", " x", "x ".repeat(60)]) {
    assert.throws(
      () => parseRequest(request({ model })),
      (error) => error instanceof WorkerError && error.code === "INVALID_REQUEST" && !error.message.includes(model)
    );
  }
});

test("rejects missing identifiers, unsupported fields and excess grants", () => {
  const missingWorkspace = request();
  delete missingWorkspace.workspaceId;
  errorCode(() => parseRequest(missingWorkspace), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ ["customer-controlled-key"]: true })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ tools: ["shell"] })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ grants: ["read", "network"] })), "PERMISSION_DENIED");
});

test("accepts only workspace-relative paths without traversal or platform escapes", () => {
  for (const path of ["/etc/passwd", "../outside", "src/../../outside", "C:\\windows\\file", "\\\\server\\share", "src/./file"]) {
    errorCode(() => parseRequest(request({ inputs: [path] })), "INVALID_PATH");
  }
  assert.deepEqual(parseRequest(request({ inputs: ["packages/a/index.mjs"] })).inputs, ["packages/a/index.mjs"]);
});

test("enforces request size, file count, goal and numeric bounds", () => {
  errorCode(() => parseRequest(request({ goal: "x".repeat(4001) })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ inputs: Array(101).fill("a.mjs") })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ timeoutMs: 300001 })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ outputLimit: 65537 })), "INVALID_REQUEST");
  errorCode(() => parseRequest(request({ goal: "x".repeat(65537) })), "INPUT_LIMIT");
});

test("fake runs are deterministic and preserve the run ID", () => {
  const first = run(request());
  const second = run(request());
  assert.deepEqual(first, second);
  assert.equal(first.runId, "run-001");
  assert.equal(first.outcome, "succeeded");
});

test("fake runner has typed cancellation, deadline and output-cap failures", () => {
  errorCode(() => run(request(), { signal: { aborted: true } }), "CANCELLED");
  errorCode(() => run(request(), { elapsedMs: 1000 }), "TIMEOUT");
  errorCode(() => run(request({ outputLimit: 10 })), "OUTPUT_LIMIT");
});
