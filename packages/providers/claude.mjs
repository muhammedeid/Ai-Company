import {
  WorkerError,
  parseRequest,
  checkRunOptions,
  enforceOutputLimit,
} from "./contract.mjs";

const ALIASES = new Set(["sonnet", "opus", "haiku"]);

function waiting(reason) {
  return { status: "waiting", reason };
}

function failure(code) {
  return { status: "failure", code };
}

function validCapability(capability, model) {
  if (!capability || typeof capability !== "object") return "capability-unknown";
  if (capability.status !== "selectable") return "not-selectable";
  if (capability.model !== model) return "model-not-confirmed";
  if (capability.login !== "known") return "login-unknown";
  if (capability.quota !== "available") return "quota-unavailable";
  if (capability.paidFallback === true) return "paid-fallback-disabled";
  if (capability.paidFallback !== false) return "paid-fallback-unconfirmed";
  return null;
}

function safeUsage(value) {
  const usage = value && typeof value === "object" ? value : {};
  const inputTokens = Number.isSafeInteger(usage.input_tokens) && usage.input_tokens >= 0
    ? usage.input_tokens : null;
  const outputTokens = Number.isSafeInteger(usage.output_tokens) && usage.output_tokens >= 0
    ? usage.output_tokens : null;
  return { inputTokens, outputTokens, cost: "unknown" };
}

function parseFinal(stdout) {
  if (typeof stdout !== "string") throw new WorkerError("INVALID_OUTPUT", "CLI output is invalid.");
  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    throw new WorkerError("INVALID_OUTPUT", "CLI output is invalid.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.is_error === true ||
      (typeof value.subtype === "string" && /error/i.test(value.subtype)) ||
      typeof value.result !== "string" || value.result.trim().length === 0) {
    throw new WorkerError("INVALID_OUTPUT", "CLI output is invalid.");
  }
  return {
    text: value.result,
    usage: safeUsage(value.usage),
  };
}

function runWithDeadline(run, args, request, signal) {
  const controller = new AbortController();
  let timer;
  let onAbort;
  const interruption = new Promise((_, reject) => {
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
    command: "claude",
    args,
    stdin: request.goal,
    timeoutMs: request.timeoutMs,
    signal: controller.signal,
    outputLimit: request.outputLimit,
  }));
  return Promise.race([call, interruption]).finally(() => {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  });
}

export async function runClaude(request, { run, capability, signal } = {}) {
  let parsed;
  try {
    parsed = parseRequest(request);
  } catch (error) {
    return failure(error instanceof WorkerError ? error.code : "INVALID_REQUEST");
  }

  if (!ALIASES.has(parsed.model)) return waiting("unsupported-model");
  const reason = validCapability(capability, parsed.model);
  if (reason) return waiting(reason);
  if (typeof run !== "function") return waiting("runner-unavailable");

  try {
    checkRunOptions({ signal }, parsed.timeoutMs);
    const args = ["-p", "--output-format", "json", "--model", parsed.model];
    const result = await runWithDeadline(run, args, parsed, signal);
    checkRunOptions({ signal, elapsedMs: result?.elapsedMs ?? 0 }, parsed.timeoutMs);
    if (!result || result.exitCode !== 0) return failure("execution-failed");
    if (typeof result.stdout !== "string" ||
        Buffer.byteLength(result.stdout, "utf8") > parsed.outputLimit) {
      return failure("OUTPUT_LIMIT");
    }
    const final = parseFinal(result.stdout);
    const completed = {
      status: "completed",
      runId: parsed.runId,
      text: final.text,
      usage: final.usage,
    };
    enforceOutputLimit(completed, parsed.outputLimit);
    return completed;
  } catch (error) {
    if (error instanceof WorkerError) return failure(error.code);
    if (error && error.code === "ENOENT") return failure("MISSING_CLI");
    return failure("EXECUTION_FAILED");
  }
}
