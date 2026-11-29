import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWebRiskResponse, webRiskAdapter } from "../src/adapters/webrisk.js";
import type { FetchLike } from "../src/types.js";

const KEY = "test-key-not-real";

test("without a key it reports not_checked and makes no request", async () => {
  let called = false;
  const fetch: FetchLike = async () => {
    called = true;
    throw new Error("should not be called");
  };
  const r = await webRiskAdapter(undefined).check("example.com", { fetch, timeoutMs: 1000 });
  assert.equal(r.status, "not_checked");
  assert.match(r.detail, /MISFLAG_WEBRISK_KEY/);
  assert.equal(called, false);
  assert.equal((await webRiskAdapter("").check("example.com", { fetch, timeoutMs: 1000 })).status, "not_checked");
});

test("with a key it queries uris.search with the three threat types", async () => {
  let seen = "";
  const fetch: FetchLike = async (url) => {
    seen = url;
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const r = await webRiskAdapter(KEY).check("example.com", { fetch, timeoutMs: 1000 });
  assert.equal(r.status, "clear");
  const u = new URL(seen);
  assert.equal(u.origin + u.pathname, "https://webrisk.googleapis.com/v1/uris:search");
  assert.deepEqual(u.searchParams.getAll("threatTypes"), ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]);
  assert.equal(u.searchParams.get("uri"), "http://example.com/");
});

test("a threat in the response is flagged", () => {
  const r = parseWebRiskResponse({ threat: { threatTypes: ["SOCIAL_ENGINEERING"], expireTime: "2026-01-01T00:00:00Z" } });
  assert.equal(r.status, "flagged");
  assert.equal(r.detail, "Listed as SOCIAL_ENGINEERING");
});

test("errors never contain the API key", async () => {
  const fetch: FetchLike = async (url) => {
    throw new Error(`Request to host failed (${url.length} chars)`);
  };
  const r = await webRiskAdapter(KEY).check("example.com", { fetch, timeoutMs: 1000 });
  assert.equal(r.status, "error");
  assert.ok(!r.detail.includes(KEY));
  const http = await webRiskAdapter(KEY).check("example.com", {
    fetch: async () => ({ ok: false, status: 403, json: async () => ({}) }),
    timeoutMs: 1000,
  });
  assert.equal(http.detail, "HTTP 403");
});
