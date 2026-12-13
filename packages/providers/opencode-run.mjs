import {
  WorkerError,
  checkRunOptions,
  enforceOutputLimit,
  parseRequest
} from "./contract.mjs";
import { validateRoutes } from "./config.mjs";

function fail(code, message) {
  throw new WorkerError(code, message);
}

function isConfirmedModel(requestModel, capability) {
  if (!capability ||
      capability.status !== "selectable" ||
      capability.model !== requestModel ||
      (capability.runner !== undefined && capability.runner !== "opencode")) return false;

  const [validated] = validateRoutes({
    selected: { runner: "opencode", model: requestModel }
  });
  return validated?.status === "configured" && validated.model === requestModel;
}

function readEvents(stdout) {
  const events = stdout.split(/\r?\n/).filter((line) => line.trim().length > 0);
  let text = "";
  let usage = null;
  let finished = false;
  let started = false;

  for (const line of events) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      fail("INVALID_EVENT", "Runner output contains an incomplete or malformed event.");
    }
    if (!event || typeof event !== "object" || Array.isArray(event) || typeof event.type !== "string") {
      fail("INVALID_EVENT", "Runner output contains an invalid event.");
    }
    if (finished) fail("INVALID_EVENT", "Runner output continued after its terminal event.");

    if (event.type === "step_start") {
      if (started || text.length > 0) {
        fail("INVALID_EVENT", "Runner output contains an unexpected start event.");
      }
      started = true;
      continue;
    }

    if (event.type === "text") {
      if (typeof event.part?.text !== "string") {
        fail("INVALID_EVENT", "Text event is missing its text part.");
      }
      text += event.part.text;
      continue;
    }

    if (event.type === "error") {
      fail("RUN_FAILED", "OpenCode reported a failed run.");
    }

    if (event.type === "step_finish") {
      if (event.part?.reason !== "stop") {
        fail("RUN_FAILED", "OpenCode finished without a successful stop reason.");
      }
      const tokens = event.part?.tokens;
      if (!tokens || !Number.isSafeInteger(tokens.input) || tokens.input < 0 ||
          !Number.isSafeInteger(tokens.output) || tokens.output < 0) {
        fail("INVALID_USAGE", "OpenCode returned invalid token usage.");
      }
      usage = { inputTokens: tokens.input, outputTokens: tokens.output };
      finished = true;
      continue;
    }

    fail("UNSUPPORTED_EVENT", "OpenCode returned an unsupported event type.");
  }

  if (!finished) fail("WAITING", "OpenCode output ended before a terminal event.");
  if (text.trim().length === 0) fail("WAITING", "OpenCode finished without usable text.");
  return { text, usage };
}

export async function runOpenCode(request, options = {}) {
  const parsed = parseRequest(request);

  if (!isConfirmedModel(parsed.model, options.capability)) {
    fail("CAPABILITY_UNAVAILABLE", "The requested provider/model is not explicitly verified as selectable.");
  }
  if (typeof options.run !== "function") {
    fail("RUNNER_UNAVAILABLE", "An injected OpenCode runner is required.");
  }

  checkRunOptions(options, parsed.timeoutMs);

  let processResult;
  try {
    processResult = await options.run({
      command: "opencode",
      args: ["run", "--format", "json", "--model", parsed.model],
      stdin: parsed.goal,
      timeoutMs: parsed.timeoutMs,
      signal: options.signal,
      outputLimit: parsed.outputLimit
    });
  } catch (error) {
    if (options.signal?.aborted || error?.name === "AbortError" || error?.code === "CANCELLED") {
      fail("CANCELLED", "Run was cancelled.");
    }
    if (error?.name === "TimeoutError" || error?.code === "ETIMEDOUT" || error?.code === "TIMEOUT") {
      fail("TIMEOUT", "Run reached its deadline.");
    }
    fail("RUN_FAILED", "Injected OpenCode runner failed.");
  }

  if (options.signal?.aborted || processResult?.cancelled === true) {
    fail("CANCELLED", "Run was cancelled.");
  }
  if (processResult?.timedOut === true) {
    fail("TIMEOUT", "Run reached its deadline.");
  }
  if (!processResult || !Number.isInteger(processResult.exitCode) || typeof processResult.stdout !== "string") {
    fail("RUN_FAILED", "Injected OpenCode runner returned an invalid process result.");
  }

  const outputBytes = Buffer.byteLength(processResult.stdout, "utf8");
  if (outputBytes > parsed.outputLimit) {
    fail("OUTPUT_LIMIT", "OpenCode output exceeded the configured byte limit.");
  }
  if (processResult.exitCode !== 0) {
    fail("RUN_FAILED", "OpenCode exited unsuccessfully.");
  }

  const { text, usage } = readEvents(processResult.stdout);
  checkRunOptions(options, parsed.timeoutMs);

  return enforceOutputLimit({
    runId: parsed.runId,
    outcome: "succeeded",
    summary: text,
    evidence: {
      changedPaths: [],
      checkCommands: [],
      checkResults: []
    },
    usage: {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens
    }
  }, parsed.outputLimit);
}
