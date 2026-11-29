/** Outcome of one list source for one domain. */
export type CheckStatus = "flagged" | "clear" | "not_checked" | "error";

/** How a flag was found. "blocklist" is a direct entry, "fuzzy" is a lookalike match. */
export type MatchType = "blocklist" | "fuzzy";

/** The list entry that produced a flag. */
export interface ListMatch {
  readonly type: MatchType;
  /** The entry on the list that matched, for example a parent domain. */
  readonly entry: string;
}

export type FirstSeen =
  | { readonly status: "available"; readonly date: string; readonly commit: string; readonly url: string }
  | { readonly status: "unavailable"; readonly reason: string };

export type HistoryLookup = (source: string, entry: string) => Promise<FirstSeen>;

/** Result returned by every adapter. */
export interface SourceResult {
  /** Display name of the list source, for example "MetaMask". */
  readonly source: string;
  readonly status: CheckStatus;
  /** Short human readable explanation. */
  readonly detail: string;
  /** Present when status is "flagged". */
  readonly match?: ListMatch;
  readonly firstSeen?: FirstSeen;
}

/** The subset of the global fetch that adapters use. Injected so tests never touch the network. */
export type FetchLike = (input: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}>;

/** Everything an adapter may need from the outside world. */
export interface AdapterContext {
  readonly fetch: FetchLike;
  /** Request timeout in milliseconds. */
  readonly timeoutMs: number;
  readonly history?: HistoryLookup | undefined;
}

/** A list source. `domain` is already normalised (see normaliseDomain). */
export interface Adapter {
  readonly source: string;
  check(domain: string, ctx: AdapterContext): Promise<SourceResult>;
}
