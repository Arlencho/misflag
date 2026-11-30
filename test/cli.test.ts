import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { defaultAdapters } from "../src/check.js";
import { EXIT_CLEAR, EXIT_ERROR, EXIT_FLAGGED, run, type CliDeps } from "../src/cli.js";
import type { FetchLike } from "../src/types.js";
import { FIXED_NOW, fixtureFetch } from "./helpers.js";

function deps(fetch: FetchLike = fixtureFetch()): CliDeps & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { fetch, now: FIXED_NOW, env: {}, stdout: (t) => out.push(t), stderr: (t) => err.push(t), out, err };
}

test("exit 0 and a table for a clean domain", async () => {
  const d = deps();
  assert.equal(await run(["check", "https://www.Example.com/x"], d), EXIT_CLEAR);
  const text = d.out.join("\n");
  assert.match(text, /^Domain {3}example\.com$/m);
  assert.match(text, /^Checked {2}2026-01-02 04:04:05 Europe\/Stockholm$/m);
  assert.match(text, /^MetaMask {9}Clear {8}Not on blacklist/m);
  assert.match(text, /^Blockaid {9}Not checked {2}No access yet$/m);
  assert.match(text, /example\.com is clear on 2 of 2 checked lists\. 5 sources not checked\.$/);
});

test("exit 1 when any list flags the domain", async () => {
  const d = deps();
  assert.equal(await run(["check", "app.scam-dot.com"], d), EXIT_FLAGGED);
  assert.match(d.out.join("\n"), /is flagged by 1 of 2 checked lists \(Polkadot\.js\)/);
});

test("--json prints the report with every source", async () => {
  const d = deps();
  assert.equal(await run(["check", "evil-wallet.com", "--json"], d), EXIT_FLAGGED);
  const report = JSON.parse(d.out.join("")) as { domain: string; checkedAt: string; results: { source: string; status: string }[]; summary: { status: string } };
  assert.equal(report.domain, "evil-wallet.com");
  assert.equal(report.checkedAt, "2026-01-02T03:04:05.000Z");
  assert.equal(report.summary.status, "flagged");
  assert.deepEqual(
    report.results.map((r) => [r.source, r.status]),
    [
      ["MetaMask", "flagged"],
      ["Polkadot.js", "clear"],
      ["Google Web Risk", "not_checked"],
      ["Blockaid", "not_checked"],
      ["Phantom", "not_checked"],
      ["ChainPatrol", "not_checked"],
      ["ScamSniffer", "not_checked"],
    ],
  );
});

test("exit 2 when a list cannot be fetched and nothing is flagged", async () => {
  const d = deps(async () => {
    throw new Error("getaddrinfo ENOTFOUND");
  });
  assert.equal(await run(["check", "example.com"], d), EXIT_ERROR);
  assert.match(d.out.join("\n"), /could not be fully checked\. 2 lists failed/);
});

test("flagged wins over an error in another source", async () => {
  const fx = fixtureFetch();
  const fetch: FetchLike = async (url, init) => {
    if (url.includes("polkadot")) throw new Error("down");
    return fx(url, init);
  };
  assert.equal(await run(["check", "evil-wallet.com"], deps(fetch)), EXIT_FLAGGED);
});

test("exit 2 for invalid domain and bad usage", async () => {
  const d = deps();
  assert.equal(await run(["check", "not a domain"], d), EXIT_ERROR);
  assert.match(d.err.join("\n"), /Invalid domain/);
  assert.equal(await run([], deps()), EXIT_ERROR);
  assert.equal(await run(["check"], deps()), EXIT_ERROR);
  assert.equal(await run(["check", "a.com", "b.com"], deps()), EXIT_ERROR);
  assert.equal(await run(["check", "a.com", "--yaml"], deps()), EXIT_ERROR);
});

test("MISFLAG_WEBRISK_KEY enables Web Risk", async () => {
  const fx = fixtureFetch();
  const fetch: FetchLike = async (url, init) =>
    url.startsWith("https://webrisk.googleapis.com/") ? { ok: true, status: 200, json: async () => ({}) } : fx(url, init);
  const d = { ...deps(fetch), env: { MISFLAG_WEBRISK_KEY: "k" } };
  assert.equal(await run(["check", "example.com"], d), EXIT_CLEAR);
  assert.match(d.out.join("\n"), /clear on 3 of 3 checked lists\. 4 sources not checked\./);
  assert.equal(defaultAdapters().length, 7);
});

test("compiled bin returns exit 2 for bad input without touching the network", () => {
  const bin = fileURLToPath(new URL("../src/bin.js", import.meta.url));
  const bad = spawnSync(process.execPath, [bin, "check", "not a domain"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Invalid domain/);
  const usage = spawnSync(process.execPath, [bin], { encoding: "utf8" });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /Usage: misflag check/);
  const version = spawnSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), "0.1.0");
});

test("history is opt-in and reports the matching parent with UTC JSON dates", async () => {
  const firstSeen = { status: "available" as const, date: "2020-07-01T12:00:00.000Z", commit: "a".repeat(40), url: "https://example.invalid/commit/a" };
  const d = { ...deps(), history: async (source: string, entry: string) => {
    assert.equal(source, "Polkadot.js");
    assert.equal(entry, "scam-dot.com");
    return firstSeen;
  } };
  await run(["check", "app.scam-dot.com", "--json"], d);
  assert.ok(!d.out[0]?.includes("firstSeen"));
  d.out.length = 0;
  assert.equal(await run(["check", "app.scam-dot.com", "--history", "--json"], d), EXIT_FLAGGED);
  const report = JSON.parse(d.out[0] ?? "") as { results: { firstSeen?: unknown }[] };
  assert.deepEqual(report.results[1]?.firstSeen, firstSeen);
  assert.equal(report.results[0]?.firstSeen, undefined);
  d.out.length = 0;
  await run(["check", "app.scam-dot.com", "--history"], d);
  assert.match(d.out[0] ?? "", /Added 2020-07-01 14:00:00 Europe\/Stockholm in commit aaaaaaa/);
  assert.ok(d.out[0]?.includes(firstSeen.url));
});

test("unavailable history preserves a flag and every source", async () => {
  const d = { ...deps(), history: async () => ({ status: "unavailable" as const, reason: "Git is not installed or not on PATH" }) };
  assert.equal(await run(["check", "evil-wallet.com", "--history"], d), EXIT_FLAGGED);
  assert.match(d.out[0] ?? "", /Not available: Git is not installed/);
  assert.match(d.out[0] ?? "", /Blockaid +Not checked +No access yet/);
});

test("a history timeout preserves the flag, exit code and JSON reason", async () => {
  const d = { ...deps(), history: async () => ({ status: "unavailable" as const, reason: "History lookup timed out" }) };
  assert.equal(await run(["check", "evil-wallet.com", "--history", "--json"], d), EXIT_FLAGGED);
  const report = JSON.parse(d.out[0] ?? "") as { results: { status: string; firstSeen?: unknown }[] };
  const flagged = report.results.find((result) => result.status === "flagged");
  assert.deepEqual(flagged?.firstSeen, { status: "unavailable", reason: "History lookup timed out" });
});

test("clear and fuzzy matches do not request Git history", async () => {
  const d = { ...deps(), history: async (): Promise<never> => { throw new Error("Unexpected history lookup"); } };
  assert.equal(await run(["check", "example.com", "--history"], d), EXIT_CLEAR);
  assert.equal(await run(["check", "opensea.xyz", "--history"], d), EXIT_FLAGGED);
  assert.match(d.out[1] ?? "", /Not available: Fuzzy matches are not blacklist entries/);
});

test("a failed history reader does not turn a flagged source into an error", async () => {
  const d = { ...deps(), history: async (): Promise<never> => { throw new Error("Fixture failure"); } };
  assert.equal(await run(["check", "evil-wallet.com", "--history"], d), EXIT_FLAGGED);
  assert.match(d.out[0] ?? "", /MetaMask +Flagged/);
  assert.match(d.out[0] ?? "", /Not available: History lookup failed/);
});
