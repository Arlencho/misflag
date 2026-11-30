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

class HistoryTimeout extends Error {}

async function git(args: string[], input?: string, deadline = Infinity): Promise<string> {
  const remaining = deadline - performance.now();
  if (remaining <= 0) throw new HistoryTimeout();
  const pending = exec("git", args, {
    encoding: "utf8", timeout: Math.max(1, Math.ceil(Math.min(600_000, remaining))), killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  pending.child.stdin?.end(input);
  try {
    const { stdout } = await pending;
    if (performance.now() >= deadline) throw new HistoryTimeout();
    return stdout.trim();
  } catch (error) {
    if (performance.now() >= deadline || (error as { killed?: boolean }).killed) throw new HistoryTimeout();
    throw error;
  }
}

/** Searches the published branch from its oldest commit, checking membership in the requested field. */
export async function lookupHistory(repo: string, source: HistorySource, entry: string): Promise<FirstSeen> {
  return searchHistory(repo, source, entry, ["HEAD"]);
}

async function searchHistory(repo: string, source: HistorySource, entry: string, revisions: string[], deadline = Infinity): Promise<FirstSeen> {
  const run = (args: string[]): Promise<string> => git(args, undefined, deadline);
  const contains = async (commit: string): Promise<boolean> => {
    if (!(await run(["-C", repo, "ls-tree", commit, "--", source.path]))) return false;
    const raw: unknown = JSON.parse(await run(["-C", repo, "show", `${commit}:${source.path}`]));
    const entries = isRecord(raw) ? raw[source.field] : undefined;
    return Array.isArray(entries) && entries.some((value: unknown) =>
      typeof value === "string" && value.trim().toLowerCase().replace(/^\*\./, "") === entry);
  };
  const escaped = entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[a-z]/gi, (letter) => `[${letter.toLowerCase()}${letter.toUpperCase()}]`);
  const commits = await run(["-C", repo, "log", "--first-parent", "--reverse", "--format=%H", `-G${escaped}`, ...revisions, "--", source.path]);
  for (const commit of commits.split("\n").filter(Boolean)) {
    if (!(await contains(commit))) continue;
    const parents = await run(["-C", repo, "show", "-s", "--format=%P", commit]);
    const parent = parents.split(" ")[0];
    if (parent && await contains(parent)) continue;
    const date = new Date(await run(["-C", repo, "show", "-s", "--format=%cI", commit])).toISOString();
    return { status: "available", date, commit, url: `${source.url}/commit/${commit}` };
  }
  return { status: "unavailable", reason: "Matching entry was not found in list history" };
}

/** Creates a lazy history reader. No disk or network access occurs until a direct match needs history. */
export function createHistoryLookup(cacheDir: string = join(homedir(), ".cache", "misflag"),
  timeoutMs: number = Number(process.env.MISFLAG_HISTORY_TIMEOUT ?? 30) * 1000): HistoryLookup {
  return async (sourceName, entry) => {
    const source = SOURCES[sourceName];
    if (!source) return { status: "unavailable", reason: "History is not supported for this source" };
    const deadline = performance.now() + (Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 30_000);
    const run = (args: string[], input?: string): Promise<string> => git(args, input, deadline);
    try {
      await mkdir(cacheDir, { recursive: true });
      const repo = join(cacheDir, sourceName === "MetaMask" ? "metamask.git" : "polkadot.git");
      const exists = await stat(repo).then(() => true, (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw error;
      });
      if (exists) {
        await run(["-C", repo, "fetch", "--no-tags", "origin", "+HEAD:refs/heads/history"]);
      } else {
        const temporary = await mkdtemp(join(cacheDir, "clone-"));
        try {
          await run(["clone", "--bare", "--single-branch", "--no-tags", "--filter=blob:none", source.url, temporary]);
          await run(["-C", temporary, "fetch", "--no-tags", "origin", "+HEAD:refs/heads/history"]);
          await rename(temporary, repo);
        } finally {
          await rm(temporary, { recursive: true, force: true });
        }
      }
      await run(["-C", repo, "symbolic-ref", "HEAD", "refs/heads/history"]);
      const commits = (await run(["-C", repo, "rev-list", "--first-parent", "--reverse", "HEAD", "--", source.path])).split("\n").filter(Boolean);
      for (let offset = 0; offset < commits.length; offset += 256) {
        const tip = commits[Math.min(offset + 255, commits.length - 1)];
        if (!tip) continue;
        const previous = commits[offset - 1];
        const revisions = previous ? [tip, `^${previous}`] : [tip];
        const objects = await run(["-C", repo, "rev-list", "--first-parent", "--objects", "--missing=print", ...revisions, "--", source.path]);
        const missing = objects.split("\n").filter((line) => line.startsWith("?")).map((line) => line.slice(1));
        if (missing.length > 0) {
          // Promised blobs need the same negotiation mode as Git's lazy fetch.
          await run(["-C", repo, "-c", "fetch.negotiationAlgorithm=noop", "fetch", "--no-tags", "--no-write-fetch-head", "--recurse-submodules=no", "--filter=blob:none", "--stdin", "origin"], missing.join("\n") + "\n");
        }
        const result = await searchHistory(repo, source, entry, revisions, deadline);
        if (result.status === "available") return result;
      }
      return { status: "unavailable", reason: "Matching entry was not found in list history" };
    } catch (error) {
      if (error instanceof HistoryTimeout || performance.now() >= deadline) {
        return { status: "unavailable", reason: "History lookup timed out" };
      }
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
