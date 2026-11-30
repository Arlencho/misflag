import { withHistory } from "../history.js";
import { domainAndParents } from "../domain.js";
import { SourceFetchError } from "../errors.js";
import { describe, fetchJson, isRecord, stringArray } from "../fetch-json.js";
import { formatCount } from "../format-number.js";
import type { Adapter, AdapterContext, SourceResult } from "../types.js";

export const POLKADOT_SOURCE = "Polkadot.js";
export const POLKADOT_LIST_URL = "https://raw.githubusercontent.com/polkadot-js/phishing/master/all.json";

/** Parsed polkadot-js/phishing all.json. */
export interface PolkadotList {
  readonly allow: ReadonlySet<string>;
  readonly deny: ReadonlySet<string>;
}

/**
 * Validates and indexes all.json. Allow entries written as "*.host" are stored as "host".
 * The "denySub" field (path entries such as x.com/account) is not used.
 */
export function parsePolkadotList(raw: unknown): PolkadotList {
  if (!isRecord(raw)) throw new SourceFetchError(POLKADOT_SOURCE, "List is not a JSON object");
  const clean = (list: string[]): string[] => list.map((d) => d.trim().toLowerCase().replace(/^\*\./, ""));
  return {
    allow: new Set(clean(stringArray(POLKADOT_SOURCE, raw["allow"], "allow"))),
    deny: new Set(clean(stringArray(POLKADOT_SOURCE, raw["deny"], "deny"))),
  };
}

/**
 * Flags when the domain or a parent is on the deny list. An allow entry overrides it
 * when the allow entry is at least as specific as the deny entry, so allow "github.io"
 * does not hide deny "evil.github.io", but allow "good.example.com" does override
 * deny "example.com" for good.example.com and its subdomains.
 */
export function matchPolkadot(domain: string, list: PolkadotList): SourceResult {
  const chain = domainAndParents(domain); // Most specific first
  const denyIndex = chain.findIndex((d) => list.deny.has(d));
  const allowIndex = chain.findIndex((d) => list.allow.has(d));

  if (denyIndex === -1) {
    if (allowIndex !== -1) return { source: POLKADOT_SOURCE, status: "clear", detail: `On allow list as ${chain[allowIndex]}` };
    return { source: POLKADOT_SOURCE, status: "clear", detail: `Not on deny list (${formatCount(list.deny.size)} entries)` };
  }
  const denied = chain[denyIndex] ?? domain;
  if (allowIndex !== -1 && allowIndex <= denyIndex) {
    return {
      source: POLKADOT_SOURCE,
      status: "clear",
      detail: `On allow list as ${chain[allowIndex]}, which overrides the deny entry ${denied}`,
    };
  }
  const detail = denied === domain ? `On deny list as ${denied}` : `Parent domain ${denied} is on deny list`;
  return { source: POLKADOT_SOURCE, status: "flagged", detail, match: { type: "blocklist", entry: denied } };
}

/** Adapter that downloads the public polkadot-js/phishing list and matches against it. */
export function polkadotAdapter(url: string = POLKADOT_LIST_URL): Adapter {
  return {
    source: POLKADOT_SOURCE,
    async check(domain: string, ctx: AdapterContext): Promise<SourceResult> {
      try {
        return await withHistory(matchPolkadot(domain, parsePolkadotList(await fetchJson(POLKADOT_SOURCE, url, ctx))), ctx.history);
      } catch (err) {
        return { source: POLKADOT_SOURCE, status: "error", detail: describe(err) };
      }
    },
  };
}
