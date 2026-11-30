import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createHistoryLookup, lookupHistory } from "../src/history.js";

for (const [path, field] of [["src/config.json", "blacklist"], ["all.json", "deny"]] as const) {
  test(`history finds the first ${field} addition, before removal and readdition`, async () => {
    const repo = mkdtempSync(join(tmpdir(), "misflag-test-"));
    const git = (...args: string[]): string => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
    try {
      git("init", "-b", "main");
      git("config", "user.name", "Fixture");
      git("config", "user.email", "fixture@example.invalid");
      mkdirSync(join(repo, "src"));
      const commit = (list: string[], other: string[]): string => {
        writeFileSync(join(repo, path), JSON.stringify({ [field]: list, allow: other }, null, 2));
        git("add", path);
        git("commit", "-qm", "Update fixture");
        return git("rev-parse", "HEAD");
      };
      commit([], ["evil.example"]);
      const first = commit([" EVIL.EXAMPLE "], []);
      commit([], []);
      commit(["evil.example"], []);
      const result = await lookupHistory(repo, { path, field, url: "https://example.invalid/list" }, "evil.example");
      assert.deepEqual(result, {
        status: "available", commit: first,
        date: new Date(git("show", "-s", "--format=%cI", first)).toISOString(),
        url: `https://example.invalid/list/commit/${first}`,
      });
      assert.deepEqual(await lookupHistory(repo, { path, field, url: "https://example.invalid/list" }, "absent.example"), {
        status: "unavailable", reason: "Matching entry was not found in list history",
      });
      const cache = join(repo, "cache");
      mkdirSync(cache);
      git("config", "uploadpack.allowFilter", "true");
      git("config", "uploadpack.allowAnySHA1InWant", "true");
      const name = field === "blacklist" ? "metamask.git" : "polkadot.git";
      const sourceName = field === "blacklist" ? "MetaMask" : "Polkadot.js";
      git("clone", "--bare", "--filter=blob:none", pathToFileURL(repo).href, join(cache, name));
      const cached = await createHistoryLookup(cache)(sourceName, "evil.example");
      assert.equal(cached.status, "available");
      if (cached.status === "available") assert.equal(cached.commit, first);
      if (field === "blacklist") {
        for (let i = 0; i < 256; i++) commit([], [`unused-${i}.example`]);
      }
      const later = commit(["later.example"], []);
      const refreshed = await createHistoryLookup(cache)(sourceName, "later.example");
      assert.equal(refreshed.status, "available");
      if (refreshed.status === "available") assert.equal(refreshed.commit, later);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
}

test("missing Git reports unavailable and removes the incomplete clone", () => {
  const cache = mkdtempSync(join(tmpdir(), "misflag-cache-"));
  try {
    const script = `import { createHistoryLookup } from './dist/src/history.js';
      console.log(JSON.stringify(await createHistoryLookup(process.argv[1])('MetaMask', 'evil.example')));`;
    const result = execFileSync(process.execPath, ["--input-type=module", "-e", script, cache], {
      encoding: "utf8", env: { ...process.env, PATH: join(cache, "missing") },
    });
    assert.deepEqual(JSON.parse(result), { status: "unavailable", reason: "Git is not installed or not on PATH" });
    assert.deepEqual(readdirSync(cache), []);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});
