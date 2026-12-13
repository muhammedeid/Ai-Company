import {
  WorkerError,
  parseRequest,
  checkRunOptions,
  enforceOutputLimit,
} from "./contract.mjs";

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}(?:\/[A-Za-z0-9][A-Za-z0-9._:-]{0,79})?$/;

function waiting(reason) {
  return { status: "waiting", reason };
}

function validCapability(capability, model) {
  if (!capability || typeof capability !== "object" ||
      capability.source !== "fixture") return "cli-capability-unconfirmed";
  if (capability.cliStatus !== "available") return "cli-unavailable";
  if (typeof capability.modelId !== "string" || capability.modelId !== model ||
      !MODEL_ID.test(capability.modelId)) return "model-unconfirmed";
  if (capability.quota !== "available") return "quota-unavailable";
  if (capability.paidFallback === true) return "paid-fallback-disabled";
  if (capability.paidFallback !== false) return "paid-fallback-unconfirmed";
  return null;
}

function safeUsage(value) {
  const usage = value && typeof value === "object" ? value : {};
  return {
    inputTokens: Number.isSafeInteger(usage.input_tokens) && usage.input_tokens >= 0
      ? usage.input_tokens : null,
    outputTokens: Number.isSafeInteger(usage.output_tokens) && usage.output_tokens >= 0
      ? usage.output_tokens : null,
    cost: "unknown",
  };
}

function parseFixture(stdout, expectedModel) {
  if (typeof stdout !== "string") return null;
  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.kind !== "antigravity-result" ||
      value.modelId !== expectedModel ||
      value.is_error === true ||
      typeof value.result !== "string" || value.result.trim().length === 0) return null;
  return { text: value.result, usage: safeUsage(value.usage) };
}

function invokeWithDeadline(run, args, request, signal) {
  const controller = new AbortController();
  let timer;
  let onAbort;
  const interrupted = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new WorkerError("TIMEOUT", "Run reached its deadline."));
    }, request.timeoutMs);
    if (signal) {
      onAbort = () => {
        controller.abort();
        reject(new WorkerError("CANCELLED", "Run was cancelled."));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
  const call = Promise.resolve().then(() => run({
    command: "agy",
    args,
    stdin: request.goal,
    timeoutMs: request.timeoutMs,
    signal: controller.signal,
    outputLimit: request.outputLimit,
  }));
  return Promise.race([call, interrupted]).finally(() => {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  });
}

export async function runAntigravity(request, { run, capability, signal } = {}) {
  let parsed;
  try {
    parsed = parseRequest(request);
  } catch (error) {
    return waiting("invalid-request");
  }

  if (!MODEL_ID.test(parsed.model)) return waiting("model-unconfirmed");
  const reason = validCapability(capability, parsed.model);
  if (reason) return waiting(reason);
  if (typeof run !== "function") return waiting("cli-unavailable");

  try {
    checkRunOptions({ signal }, parsed.timeoutMs);
    const args = ["-p", "--output-format", "json", "--model", parsed.model];
    const result = await invokeWithDeadline(run, args, parsed, signal);
    checkRunOptions({ signal, elapsedMs: result?.elapsedMs ?? 0 }, parsed.timeoutMs);
    if (!result || result.exitCode !== 0 || typeof result.stdout !== "string" ||
        Buffer.byteLength(result.stdout, "utf8") > parsed.outputLimit) {
      return waiting("malformed-output");
    }
    const fixture = parseFixture(result.stdout, parsed.model);
    if (!fixture) return waiting("malformed-output");
    const completed = {
      status: "completed",
      runId: parsed.runId,
      text: fixture.text,
      usage: fixture.usage,
    };
    enforceOutputLimit(completed, parsed.outputLimit);
    return completed;
  } catch (error) {
    if (error instanceof WorkerError && error.code === "TIMEOUT") return waiting("timeout");
    if (error instanceof WorkerError && error.code === "CANCELLED") return waiting("cancelled");
    if (error instanceof WorkerError && error.code === "OUTPUT_LIMIT") return waiting("malformed-output");
    return waiting("cli-unavailable");
  }
}
