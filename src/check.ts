import { metamaskAdapter } from "./adapters/metamask.js";
import { polkadotAdapter } from "./adapters/polkadot.js";
import { UNCHECKED_SOURCES, uncheckedAdapter } from "./adapters/unchecked.js";
import { webRiskAdapter } from "./adapters/webrisk.js";
import { normaliseDomain } from "./domain.js";
import { describe } from "./fetch-json.js";
import type { Adapter, FetchLike, HistoryLookup, SourceResult } from "./types.js";

/** Overall outcome. Flagged wins over error, error wins over clear. */
export type OverallStatus = "flagged" | "clear" | "error";

export interface CheckReport {
  readonly input: string;
  readonly domain: string;
  /** UTC ISO 8601 time the check started. */
  readonly checkedAt: string;
  readonly results: readonly SourceResult[];
  readonly summary: {
    readonly status: OverallStatus;
    readonly flagged: number;
    readonly clear: number;
    readonly errors: number;
    readonly notChecked: number;
  };
}

export interface CheckOptions {
  readonly fetch: FetchLike;
  readonly now: () => Date;
  readonly adapters: readonly Adapter[];
  readonly timeoutMs?: number;
  readonly history?: HistoryLookup | undefined;
}

export interface DefaultAdapterOptions {
  /** Google Web Risk API key. When absent, Web Risk reports not_checked. */
  readonly webRiskKey?: string | undefined;
}

/** The standard source set, in display order. */
export function defaultAdapters(opts: DefaultAdapterOptions = {}): Adapter[] {
  return [
    metamaskAdapter(),
    polkadotAdapter(),
    webRiskAdapter(opts.webRiskKey),
    ...UNCHECKED_SOURCES.map((s) => uncheckedAdapter(s.source, s.reason)),
  ];
}

/** Reduces per source results to one status and counts. */
export function summarise(results: readonly SourceResult[]): CheckReport["summary"] {
  const count = (s: SourceResult["status"]): number => results.filter((r) => r.status === s).length;
  const flagged = count("flagged");
  const errors = count("error");
  const status: OverallStatus = flagged > 0 ? "flagged" : errors > 0 ? "error" : "clear";
  return { status, flagged, clear: count("clear"), errors, notChecked: count("not_checked") };
}

/**
 * Normalises `input` and runs every adapter in parallel. Throws InvalidDomainError
 * for bad input. An adapter that throws is reported as status "error", never dropped.
 */
export async function checkDomain(input: string, opts: CheckOptions): Promise<CheckReport> {
  const domain = normaliseDomain(input);
  const checkedAt = opts.now().toISOString();
  const ctx = { fetch: opts.fetch, timeoutMs: opts.timeoutMs ?? 30_000, history: opts.history };
  const results = await Promise.all(
    opts.adapters.map(async (a): Promise<SourceResult> => {
      try {
        return await a.check(domain, ctx);
      } catch (err) {
        return { source: a.source, status: "error", detail: describe(err) };
      }
    }),
  );
  return { input, domain, checkedAt, results, summary: summarise(results) };
}
