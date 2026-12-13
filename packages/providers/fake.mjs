import {
  WorkerError,
  checkRunOptions,
  enforceOutputLimit,
  parseRequest
} from "./contract.mjs";

export function run(request, options = {}) {
  const parsed = parseRequest(request);
  checkRunOptions(options, parsed.timeoutMs);

  const result = {
    runId: parsed.runId,
    outcome: "succeeded",
    summary: `Fake runner completed task ${parsed.taskId}.`,
    evidence: {
      changedPaths: [],
      checkCommands: [],
      checkResults: []
    },
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      elapsedMs: options.elapsedMs ?? 0,
      cost: null
    }
  };

  if (options.outputText !== undefined) {
    if (typeof options.outputText !== "string") {
      throw new WorkerError("INVALID_REQUEST", "outputText must be a string.");
    }
    result.summary = options.outputText;
  }

  return enforceOutputLimit(result, parsed.outputLimit);
}
