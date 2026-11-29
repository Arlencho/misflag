import assert from "node:assert/strict";
import { test } from "node:test";
import { matchMetaMask, metamaskAdapter, parseMetaMaskConfig } from "../src/adapters/metamask.js";
import { SourceFetchError } from "../src/errors.js";
import { fixture, fixtureFetch } from "./helpers.js";

const list = parseMetaMaskConfig(fixture("metamask-config.json"));

test("flags a domain on the blacklist", () => {
  const r = matchMetaMask("evil-wallet.com", list);
  assert.equal(r.status, "flagged");
  assert.deepEqual(r.match, { type: "blocklist", entry: "evil-wallet.com" });
  assert.equal(r.detail, "On blacklist as evil-wallet.com");
});

test("flags a subdomain when a parent is on the blacklist", () => {
  const r = matchMetaMask("login.app.badparent.com", list);
  assert.equal(r.status, "flagged");
  assert.deepEqual(r.match, { type: "blocklist", entry: "badparent.com" });
  assert.match(r.detail, /Parent domain badparent\.com/);
});

test("does not flag a parent because a child is listed", () => {
  assert.equal(matchMetaMask("claim-airdrop.xyz", list).status, "clear");
});

test("whitelist on the domain or a parent overrides the blacklist", () => {
  const r = matchMetaMask("safe.badparent.com", list);
  assert.equal(r.status, "clear");
  assert.match(r.detail, /overrides the blacklist entry badparent\.com/);
  assert.equal(matchMetaMask("deep.safe.badparent.com", list).status, "clear");
});

test("fuzzy match within tolerance is flagged as fuzzy", () => {
  const r = matchMetaMask("opensae.xyz", list); // "opensae" vs "opensea" is distance 2, over tolerance 1
  assert.equal(r.status, "clear");
  const f = matchMetaMask("opnsea.xyz", list);
  assert.equal(f.status, "flagged");
  assert.deepEqual(f.match, { type: "fuzzy", entry: "opensea.io" });
  assert.match(f.detail, /^Fuzzy match with opensea\.io \(edit distance 1, tolerance 1\)$/);
});

test("fuzzy match ignores the top level domain", () => {
  assert.equal(matchMetaMask("metamask.app", list).match?.type, "fuzzy");
});

test("whitelisted domains are not fuzzy matched", () => {
  assert.equal(matchMetaMask("opensea.pro", list).status, "clear");
  assert.equal(matchMetaMask("metamask.io", list).status, "clear");
});

test("tolerance 0 disables fuzzy matching", () => {
  const strict = parseMetaMaskConfig({ ...(fixture("metamask-config.json") as object), tolerance: 0 });
  assert.equal(matchMetaMask("opnsea.xyz", strict).status, "clear");
});

test("clear result reports the list size with a space separator", () => {
  const big = parseMetaMaskConfig({
    tolerance: 0,
    fuzzylist: [],
    whitelist: [],
    blacklist: Array.from({ length: 1234 }, (_, i) => `d${i}.com`),
  });
  assert.equal(matchMetaMask("example.com", big).detail, "Not on blacklist or fuzzylist (1 234 entries)");
});

test("parse rejects a config with missing fields", () => {
  assert.throws(() => parseMetaMaskConfig({ tolerance: 1, blacklist: [] }), SourceFetchError);
  assert.throws(() => parseMetaMaskConfig([]), SourceFetchError);
  assert.throws(() => parseMetaMaskConfig({ tolerance: -1, blacklist: [], whitelist: [], fuzzylist: [] }), SourceFetchError);
});

test("adapter uses the injected fetch and reports errors as status error", async () => {
  const fetch = fixtureFetch();
  const ok = await metamaskAdapter().check("evil-wallet.com", { fetch, timeoutMs: 1000 });
  assert.equal(ok.status, "flagged");
  assert.equal(fetch.calls.length, 1);

  const failing = await metamaskAdapter().check("example.com", {
    fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    timeoutMs: 1000,
  });
  assert.deepEqual(failing, { source: "MetaMask", status: "error", detail: "HTTP 503" });
});
