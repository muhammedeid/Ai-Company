import test from "node:test";
import assert from "node:assert/strict";
import { checkLocalWrapper } from "../scripts/check-instinct.mjs";

const healthy = () => new Response(JSON.stringify({ status: "ok" }), { status: 200 });
const models = (id = "instinct") => new Response(JSON.stringify({
  object: "list", data: [{ id }],
}), { status: 200 });

test("uses bounded loopback GETs and sends bearer only to models", async () => {
  const calls = [];
  const result = await checkLocalWrapper({
    apiKey: "test-secret",
    fetchImpl: async (url, options) => {
      calls.push([url, options]);
      return url.endsWith("/health") ? healthy() : models();
    },
  });
  assert.deepEqual(result, { status: "selectable", model: "instinct" });
  assert.deepEqual(calls.map(([url]) => url), [
    "http://127.0.0.1:8000/health",
    "http://127.0.0.1:8000/v1/models",
  ]);
  for (const [url, options] of calls) {
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal);
    assert.equal(options.headers.Authorization,
      url.endsWith("/v1/models") ? "Bearer test-secret" : undefined);
  }
});

test("reports a wrong model without exposing response data", async () => {
  const result = await checkLocalWrapper({
    fetchImpl: async (url) => url.endsWith("/health") ? healthy() : models("other"),
  });
  assert.deepEqual(result, { status: "unknown-model" });
});

test("handles wrapper auth failures without exposing body or key", async () => {
  const result = await checkLocalWrapper({
    apiKey: "secret-value",
    fetchImpl: async () => new Response("secret body", { status: 403 }),
  });
  assert.deepEqual(result, { status: "health-access-denied" });
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("rejects a response body over 32 KiB", async () => {
  const calls = [];
  const result = await checkLocalWrapper({
    fetchImpl: async (url) => {
      calls.push(url);
      return url.endsWith("/health")
        ? healthy()
        : new Response(JSON.stringify({ data: [{ id: "instinct" }] }) + " ".repeat(33 * 1024),
          { status: 200 });
    },
  });
  assert.deepEqual(result, { status: "models-unavailable" });
  assert.equal(calls.length, 2);
});
