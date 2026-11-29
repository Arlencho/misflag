import assert from "node:assert/strict";
import { test } from "node:test";
import { matchPolkadot, parsePolkadotList } from "../src/adapters/polkadot.js";
import { SourceFetchError } from "../src/errors.js";
import { fixture } from "./helpers.js";

const list = parsePolkadotList(fixture("polkadot-all.json"));

test("flags a domain on the deny list", () => {
  const r = matchPolkadot("scam-dot.com", list);
  assert.equal(r.status, "flagged");
  assert.deepEqual(r.match, { type: "blocklist", entry: "scam-dot.com" });
});

test("flags a subdomain of a denied parent", () => {
  const r = matchPolkadot("app.scam-dot.com", list);
  assert.equal(r.status, "flagged");
  assert.match(r.detail, /Parent domain scam-dot\.com is on deny list/);
});

test("allow entry at least as specific as the deny entry overrides it", () => {
  const r = matchPolkadot("good.scamhost.com", list);
  assert.equal(r.status, "clear");
  assert.match(r.detail, /overrides the deny entry scamhost\.com/);
  assert.equal(matchPolkadot("a.good.scamhost.com", list).status, "clear");
  assert.equal(matchPolkadot("other.scamhost.com", list).status, "flagged");
});

test("allow on a shared host does not hide a denied subdomain", () => {
  assert.equal(matchPolkadot("evil.github.io", list).status, "flagged");
  assert.equal(matchPolkadot("fine.github.io", list).status, "clear");
  assert.equal(matchPolkadot("x.fleek.co", list).status, "flagged");
});

test("wildcard allow entry counts as the bare host", () => {
  const r = matchPolkadot("fleek.co", list);
  assert.equal(r.status, "clear");
  assert.match(r.detail, /On allow list as fleek\.co/);
});

test("clean domain is clear", () => {
  assert.equal(matchPolkadot("example.com", list).status, "clear");
});

test("parse rejects a list without deny", () => {
  assert.throws(() => parsePolkadotList({ allow: [] }), SourceFetchError);
});
