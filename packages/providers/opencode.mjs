const SAFE_ERROR = Object.freeze({ status: "unavailable" });
const ERROR_CODES = new Set(["EACCES", "EPERM", "EEXIST"]);

function errorCode(error) {
  return error && typeof error.code === "string" ? error.code : "";
}

function failure(error) {
  const code = errorCode(error);
  if (code === "ENOENT") return { status: "missing-cli" };
  if (ERROR_CODES.has(code)) return { status: "config-denied" };
  return SAFE_ERROR;
}

function modelIds(value) {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry === "string") return [entry];
      if (!entry || typeof entry !== "object") return [];
      return typeof entry.id === "string" ? [entry.id] : [];
    });
  }
  if (value && typeof value === "object") {
    if (Array.isArray(value.data)) return modelIds(value.data);
    if (Array.isArray(value.models)) return modelIds(value.models);
  }
  if (typeof value === "string") {
    try {
      return modelIds(JSON.parse(value));
    } catch {
      return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    }
  }
  return [];
}

function validId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(id);
}

export async function inspectOpenCode({ run, providerId, modelId = "instinct" } = {}) {
  if (typeof run !== "function" || !validId(providerId) || !validId(modelId) ||
      providerId.includes("/") || modelId.includes("/")) {
    return { status: "invalid-request" };
  }

  let result;
  try {
    result = await run(["models"]);
  } catch (error) {
    return failure(error);
  }

  if (result && typeof result === "object" && result.error) {
    return failure(result.error);
  }
  if (result && typeof result === "object" &&
      typeof result.exitCode === "number" && result.exitCode !== 0) {
    const stderr = typeof result.stderr === "string" ? result.stderr : "";
    const code = stderr.match(/\b(EACCES|EPERM|EEXIST)\b/)?.[1];
    return code ? { status: "config-denied" } : { status: "unavailable" };
  }

  const output = typeof result === "string" ? result :
    result && typeof result.stdout === "string" ? result.stdout : result;
  const ids = modelIds(output);
  if (ids.length === 0) return { status: "model-missing" };

  const expected = providerId + "/" + modelId;
  if (!ids.includes(expected)) return { status: "unknown-model" };
  return { status: "selectable", model: expected };
}

async function getFixture(fetchFn, path) {
  try {
    const response = await fetchFn(path, { method: "GET" });
    if (!response || typeof response.status !== "number") return { status: "unavailable" };
    if (response.status === 401 || response.status === 403) return { status: "access-denied" };
    if (response.status < 200 || response.status >= 300) return { status: "unavailable" };
    const body = typeof response.json === "function" ? await response.json() : response.body;
    return { status: "ok", body };
  } catch {
    return { status: "unavailable" };
  }
}

export async function inspectWrapper(fetchFn) {
  if (typeof fetchFn !== "function") return { status: "invalid-request" };
  const health = await getFixture(fetchFn, "/health");
  if (health.status !== "ok") return { status: "health-" + health.status };
  if (!health.body || health.body.status !== "ok") return { status: "unhealthy" };

  const models = await getFixture(fetchFn, "/v1/models");
  if (models.status !== "ok") return { status: "models-" + models.status };
  const ids = modelIds(models.body);
  return ids.includes("instinct")
    ? { status: "selectable", model: "instinct" }
    : { status: "unknown-model" };
}
