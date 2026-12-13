const REQUEST_KEYS = [
  "runId", "projectId", "taskId", "workspaceId", "roleId", "route", "model",
  "goal", "inputs", "grants", "timeoutMs", "outputLimit"
];
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*(?: [A-Za-z0-9][A-Za-z0-9._-]*)*$/;
const ALLOWED_GRANTS = new Set(["read", "edit", "test"]);
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_INPUT_FILES = 100;
const MAX_GOAL_LENGTH = 4000;

export class WorkerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "WorkerError";
    this.code = code;
  }
}

export function parseRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WorkerError("INVALID_REQUEST", "Request must be an object.");
  }

  const keys = Object.keys(value);
  const missing = REQUEST_KEYS.filter((key) => !Object.hasOwn(value, key));
  const unsupported = keys.filter((key) => !REQUEST_KEYS.includes(key));
  if (missing.length || unsupported.length) {
    throw new WorkerError("INVALID_REQUEST", "Request has missing or unsupported fields.");
  }

  let encoded;
  try {
    encoded = JSON.stringify(value);
  } catch {
    throw new WorkerError("INVALID_REQUEST", "Request must be JSON-serializable.");
  }
  if (Buffer.byteLength(encoded, "utf8") > MAX_REQUEST_BYTES) {
    throw new WorkerError("INPUT_LIMIT", "Request exceeds the 65536-byte input limit.");
  }

  for (const key of ["runId", "projectId", "taskId", "workspaceId", "roleId", "route"]) {
    if (typeof value[key] !== "string" || !ID_PATTERN.test(value[key])) {
      throw new WorkerError("INVALID_REQUEST", "Required identifiers must be opaque and contain no path separators.");
    }
  }
  if (typeof value.model !== "string" || value.model.length > 100 || !MODEL_PATTERN.test(value.model)) {
    throw new WorkerError("INVALID_REQUEST", "model must be a supported provider/model identifier or label.");
  }

  if (typeof value.goal !== "string" || value.goal.trim().length === 0 || value.goal.length > MAX_GOAL_LENGTH) {
    throw new WorkerError("INVALID_REQUEST", "goal must be a non-empty string of at most 4000 characters.");
  }

  if (!Array.isArray(value.inputs) || value.inputs.length > MAX_INPUT_FILES) {
    throw new WorkerError("INVALID_REQUEST", "inputs must be a list of at most 100 workspace-relative files.");
  }
  for (const file of value.inputs) {
    if (typeof file !== "string" || !isSafeWorkspacePath(file)) {
      throw new WorkerError("INVALID_PATH", "inputs may contain only safe workspace-relative file paths.");
    }
  }

  if (!Array.isArray(value.grants) || value.grants.some((grant) => !ALLOWED_GRANTS.has(grant))) {
    throw new WorkerError("PERMISSION_DENIED", "grants may contain only read, edit and test.");
  }
  if (new Set(value.grants).size !== value.grants.length) {
    throw new WorkerError("INVALID_REQUEST", "grants must not contain duplicates.");
  }

  if (!Number.isInteger(value.timeoutMs) || value.timeoutMs < 1 || value.timeoutMs > 300000) {
    throw new WorkerError("INVALID_REQUEST", "timeoutMs must be an integer from 1 to 300000.");
  }
  if (!Number.isInteger(value.outputLimit) || value.outputLimit < 1 || value.outputLimit > MAX_OUTPUT_BYTES) {
    throw new WorkerError("INVALID_REQUEST", "outputLimit must be an integer from 1 to 65536 bytes.");
  }

  return Object.freeze({
    ...value,
    inputs: Object.freeze([...value.inputs]),
    grants: Object.freeze([...value.grants])
  });
}

function isSafeWorkspacePath(file) {
  if (file.length === 0 || file.length > 512 || file.startsWith("/") || file.includes("\\") || file.includes(":") || /[\u0000-\u001f\u007f]/.test(file)) {
    return false;
  }
  const segments = file.split("/");
  return segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

export function enforceOutputLimit(value, limit) {
  const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
  if (bytes > limit) {
    throw new WorkerError("OUTPUT_LIMIT", `Result exceeds the configured ${limit}-byte output limit.`);
  }
  return value;
}

export function checkRunOptions({ signal, elapsedMs = 0 } = {}, timeoutMs) {
  if (signal?.aborted) {
    throw new WorkerError("CANCELLED", "Run was cancelled before completion.");
  }
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new WorkerError("INVALID_REQUEST", "elapsedMs must be a non-negative number.");
  }
  if (elapsedMs >= timeoutMs) {
    throw new WorkerError("TIMEOUT", "Run reached its deadline.");
  }
}
