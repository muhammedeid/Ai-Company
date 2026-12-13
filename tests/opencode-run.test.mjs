import test from "node:test";
import assert from "node:assert/strict";
import { WorkerError } from "../packages/providers/contract.mjs";
import { inspectOpenCode } from "../packages/providers/opencode.mjs";
import { runOpenCode } from "../packages/providers/opencode-run.mjs";

const capability = { status: "selectable", model: "instinct-tg/instinct" };
const textEvent = (text) => JSON.stringify({ type: "text", part: { text } });
const finishEvent = (reason = "stop", input = 12, output = 3) =>
  JSON.stringify({ type: "step_finish", part: { reason, tokens: { input, output } } });
const goodStdout = [textEvent("Synthetic "), textEvent("answer"), finishEvent()].join("\n");

function request(overrides = {}) {
  return {
    runId: "run-opencode-1",
    projectId: "project-1",
    taskId: "task-1",
    workspaceId: "workspace-1",
    roleId: "backend-developer",
    route: "opencode",
    model: "instinct-tg/instinct",
    goal: "Answer using synthetic fixture input.",
    inputs: [],
    grants: ["read"],
    timeoutMs: 1000,
    outputLimit: 4096,
    ...overrides
  };
}

function errorCode(promise, code) {
  return assert.rejects(promise, (error) => error instanceof WorkerError && error.code === code);
}

test("builds the exact verified CLI request and returns sanitized usage", async () => {
  let received;
  const result = await runOpenCode(request(), {
    capability,
    run: async (args) => {
      received = args;
      return { exitCode: 0, stdout: goodStdout };
    }
  });

  assert.deepEqual(received.args, ["run", "--format", "json", "--model", "instinct-tg/instinct"]);
  assert.equal(received.command, "opencode");
  assert.equal(received.stdin, request().goal);
  assert.equal(received.timeoutMs, 1000);
  assert.equal(received.outputLimit, 4096);
  assert.equal(result.runId, "run-opencode-1");
  assert.equal(result.summary, "Synthetic answer");
  assert.deepEqual(result.usage, { inputTokens: 12, outputTokens: 3 });
  assert.deepEqual(Object.keys(result.usage), ["inputTokens", "outputTokens"]);
});

test("accepts a second explicitly verified provider/model and passes it unchanged", async () => {
  const model = "openrouter/claude-3-7-sonnet";
  let received;
  const result = await runOpenCode(request({ model }), {
    capability: { status: "selectable", model },
    run: async (args) => {
      received = args;
      return { exitCode: 0, stdout: goodStdout };
    }
  });
  assert.equal(received.args.at(-1), model);
  assert.equal(result.runId, "run-opencode-1");
});

test("pipes P03 inspection through the injected fake CLI into a run", async () => {
  const fakeCli = async (requestOrArgs) => {
    if (Array.isArray(requestOrArgs) && requestOrArgs[0] === "models") {
      return { exitCode: 0, stdout: JSON.stringify(["instinct-tg/instinct"]) };
    }
    assert.equal(requestOrArgs.command, "opencode");
    return { exitCode: 0, stdout: goodStdout };
  };
  const selected = await inspectOpenCode({
    run: fakeCli,
    providerId: "instinct-tg",
    modelId: "instinct"
  });
  assert.deepEqual(selected, capability);

  const result = await runOpenCode(request(), { capability: selected, run: fakeCli });
  assert.equal(result.outcome, "succeeded");
  assert.equal(result.runId, "run-opencode-1");
});

test("rejects null IDs and unverified or mismatched provider/model before calling runner", async () => {
  let calls = 0;
  const options = { capability, run: async () => { calls++; return { exitCode: 0, stdout: goodStdout }; } };
  await errorCode(runOpenCode(request({ workspaceId: null }), options), "INVALID_REQUEST");
  await errorCode(runOpenCode(request({ model: "Gemini 4 Hydrogen" }), options), "CAPABILITY_UNAVAILABLE");
  await errorCode(runOpenCode(request(), {
    ...options, capability: { status: "selectable", model: "openrouter/other-model" }
  }), "CAPABILITY_UNAVAILABLE");
  await errorCode(runOpenCode(request(), {
    ...options, capability: { status: "selectable", runner: "claude", model: "instinct-tg/instinct" }
  }), "CAPABILITY_UNAVAILABLE");
  await errorCode(runOpenCode(request({ model: "malformed model!" }), {
    ...options, capability: { status: "selectable", model: "malformed model!" }
  }), "INVALID_REQUEST");
  assert.equal(calls, 0);
});

test("parses partial text events and a terminal NDJSON event", async () => {
  const result = await runOpenCode(request(), {
    capability,
    run: async () => ({ exitCode: 0, stdout: `{"type":"step_start","part":{}}\n{"type":"text","part":{"text":"first "}}\n${finishEvent()}\n` })
  });
  assert.equal(result.summary, "first ");
});

test("returns safe typed outcomes for partial, malformed, failed and unknown events", async () => {
  const runWith = (stdout) => runOpenCode(request(), {
    capability,
    run: async () => ({ exitCode: 0, stdout })
  });
  await errorCode(runWith(textEvent("partial")), "WAITING");
  await errorCode(runWith("{malformed\n"), "INVALID_EVENT");
  await errorCode(runWith(finishEvent("error")), "RUN_FAILED");
  await errorCode(runWith(JSON.stringify({ type: "tool_use", part: {} })), "UNSUPPORTED_EVENT");
  await errorCode(runWith(JSON.stringify({ type: "error" })), "RUN_FAILED");
  await errorCode(runWith(finishEvent()), "WAITING");
});

test("handles cancellation, timeout, process failure and output limits", async () => {
  await errorCode(runOpenCode(request(), {
    capability, signal: { aborted: true }, run: async () => ({ exitCode: 0, stdout: goodStdout })
  }), "CANCELLED");
  await errorCode(runOpenCode(request(), {
    capability, run: async () => ({ timedOut: true, exitCode: 1, stdout: "" })
  }), "TIMEOUT");
  await errorCode(runOpenCode(request(), {
    capability, run: async () => ({ exitCode: 1, stdout: "" })
  }), "RUN_FAILED");
  await errorCode(runOpenCode(request({ outputLimit: 10 }), {
    capability, run: async () => ({ exitCode: 0, stdout: goodStdout })
  }), "OUTPUT_LIMIT");
  await errorCode(runOpenCode(request(), {
    capability, run: async () => { const error = new Error("hidden detail"); error.code = "ETIMEDOUT"; throw error; }
  }), "TIMEOUT");
});

test("rejects invalid token counts and events after terminal", async () => {
  const invalidUsage = finishEvent("stop", -1, 0);
  const trailing = [finishEvent(), textEvent("unexpected")].join("\n");
  const runWith = (stdout) => runOpenCode(request(), {
    capability,
    run: async () => ({ exitCode: 0, stdout })
  });
  await errorCode(runWith(invalidUsage), "INVALID_USAGE");
  await errorCode(runWith(trailing), "INVALID_EVENT");
});
