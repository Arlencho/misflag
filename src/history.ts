import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { isRecord } from "./fetch-json.js";
import type { FirstSeen, HistoryLookup, SourceResult } from "./types.js";

const exec = promisify(execFile);

export interface HistorySource {
  readonly url: string;
  readonly path: string;
  readonly field: string;
}

const SOURCES: Readonly<Record<string, HistorySource>> = {
  MetaMask: { url: "https://github.com/MetaMask/eth-phishing-detect", path: "src/config.json", field: "blacklist" },
  "Polkadot.js": { url: "https://github.com/polkadot-js/phishing", path: "all.json", field: "deny" },
};

async function git(args: string[], input?: string): Promise<string> {
  const pending = exec("git", args, {
    encoding: "utf8", timeout: 600_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  pending.child.stdin?.end(input);
  const { stdout } = await pending;
  return stdout.trim();
}

/** Searches the published branch from its root, checking membership in the requested field. */
export async function lookupHistory(repo: string, source: HistorySource, entry: string): Promise<FirstSeen> {
  return searchHistory(repo, source, entry, ["HEAD"]);
}

async function searchHistory(repo: string, source: HistorySource, entry: string, revisions: string[]): Promise<FirstSeen> {
  const escaped = entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[a-z]/gi, (letter) => `[${letter.toLowerCase()}${letter.toUpperCase()}]`);
  const pattern = `"${source.field}"[[:space:]]*:[[:space:]]*\\[([^]]|[[:space:]])*"[[:space:]]*(\\*\\.)?${escaped}[[:space:]]*"`;
  const commits = await git(["-C", repo, "log", "--first-parent", "--reverse", "--format=%H", "--pickaxe-regex", `-S${pattern}`, ...revisions, "--", source.path]);
  for (const commit of commits.split("\n").filter(Boolean)) {
    if (!(await git(["-C", repo, "ls-tree", commit, "--", source.path]))) continue;
    const raw: unknown = JSON.parse(await git(["-C", repo, "show", `${commit}:${source.path}`]));
    const entries = isRecord(raw) ? raw[source.field] : undefined;
    if (!Array.isArray(entries) || !entries.some((value: unknown) =>
      typeof value === "string" && value.trim().toLowerCase().replace(/^\*\./, "") === entry)) continue;
    const date = new Date(await git(["-C", repo, "show", "-s", "--format=%cI", commit])).toISOString();
    return { status: "available", date, commit, url: `${source.url}/commit/${commit}` };
  }
  return { status: "unavailable", reason: "Matching entry was not found in list history" };
}

/** Creates a lazy history reader. No disk or network access occurs until a direct match needs history. */
export function createHistoryLookup(cacheDir: string = join(homedir(), ".cache", "misflag")): HistoryLookup {
  return async (sourceName, entry) => {
    const source = SOURCES[sourceName];
    if (!source) return { status: "unavailable", reason: "History is not supported for this source" };
    try {
      await mkdir(cacheDir, { recursive: true });
      const repo = join(cacheDir, sourceName === "MetaMask" ? "metamask.git" : "polkadot.git");
      const exists = await stat(repo).then(() => true, (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw error;
      });
      if (exists) {
        await git(["-C", repo, "fetch", "--no-tags", "origin", "+HEAD:refs/heads/history"]);
      } else {
        const temporary = await mkdtemp(join(cacheDir, "clone-"));
        try {
          await git(["clone", "--bare", "--single-branch", "--no-tags", "--filter=blob:none", source.url, temporary]);
          await git(["-C", temporary, "fetch", "--no-tags", "origin", "+HEAD:refs/heads/history"]);
          await rename(temporary, repo);
        } finally {
          await rm(temporary, { recursive: true, force: true });
        }
      }
      await git(["-C", repo, "symbolic-ref", "HEAD", "refs/heads/history"]);
      const commits = (await git(["-C", repo, "rev-list", "--first-parent", "--reverse", "HEAD", "--", source.path])).split("\n").filter(Boolean);
      for (let offset = 0; offset < commits.length; offset += 256) {
        const tip = commits[Math.min(offset + 255, commits.length - 1)];
        if (!tip) continue;
        const previous = commits[offset - 1];
        const revisions = previous ? [tip, `^${previous}`] : [tip];
        const objects = await git(["-C", repo, "rev-list", "--first-parent", "--objects", "--missing=print", ...revisions, "--", source.path]);
        const missing = objects.split("\n").filter((line) => line.startsWith("?")).map((line) => line.slice(1));
        if (missing.length > 0) {
          // Promised blobs need the same negotiation mode as Git's lazy fetch.
          await git(["-C", repo, "-c", "fetch.negotiationAlgorithm=noop", "fetch", "--no-tags", "--no-write-fetch-head", "--recurse-submodules=no", "--filter=blob:none", "--stdin", "origin"], missing.join("\n") + "\n");
        }
        const result = await searchHistory(repo, source, entry, revisions);
        if (result.status === "available") return result;
      }
      return { status: "unavailable", reason: "Matching entry was not found in list history" };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return { status: "unavailable", reason: code === "ENOENT" ? "Git is not installed or not on PATH" : "Could not read or update Git history" };
    }
  };
}

export async function withHistory(result: SourceResult, lookup?: HistoryLookup): Promise<SourceResult> {
  if (!lookup || result.status !== "flagged" || !result.match) return result;
  try {
    const firstSeen: FirstSeen = result.match.type === "fuzzy"
      ? { status: "unavailable", reason: "Fuzzy matches are not blacklist entries" }
      : await lookup(result.source, result.match.entry);
    return { ...result, firstSeen };
  } catch {
    return { ...result, firstSeen: { status: "unavailable", reason: "History lookup failed" } };
  }
}
