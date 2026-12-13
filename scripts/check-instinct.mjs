import { inspectWrapper } from "../packages/providers/opencode.mjs";
import { pathToFileURL } from "node:url";

const ORIGIN = "http://127.0.0.1:8000";
const BODY_LIMIT = 32 * 1024;
const TIMEOUT_MS = 3000;
const PATHS = new Set(["/health", "/v1/models"]);

async function discard(response) {
  try { await response.body?.cancel(); } catch {}
}

async function readJsonBounded(response) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > BODY_LIMIT) {
        await reader.cancel();
        throw new Error("response limit exceeded");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function createBoundedFetch(fetchImpl, apiKey) {
  return async (path, options = {}) => {
    if (!PATHS.has(path) || options.method !== "GET") {
      throw new Error("unsupported request");
    }
    const headers = {};
    if (path === "/v1/models" && apiKey) headers.Authorization = "Bearer " + apiKey;
    const response = await fetchImpl(ORIGIN + path, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status < 200 || response.status >= 300) {
      await discard(response);
      return { status: response.status };
    }
    return {
      status: response.status,
      json: () => readJsonBounded(response),
    };
  };
}

export function checkLocalWrapper({ fetchImpl = globalThis.fetch, apiKey } = {}) {
  if (typeof fetchImpl !== "function") return Promise.resolve({ status: "invalid-request" });
  return inspectWrapper(createBoundedFetch(fetchImpl, apiKey));
}

async function main() {
  const result = await checkLocalWrapper({
    apiKey: process.env.WRAPPER_API_KEY,
  });
  console.log("Wrapper diagnostic: " + result.status +
    (result.model ? " (" + result.model + ")" : ""));
  if (result.status !== "selectable") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.log("Wrapper diagnostic: unavailable");
    process.exitCode = 1;
  });
}
