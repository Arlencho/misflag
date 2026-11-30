import { withHistory } from "../history.js";
import { findSelfOrParent } from "../domain.js";
import { SourceFetchError } from "../errors.js";
import { describe, fetchJson, isRecord, stringArray } from "../fetch-json.js";
import { formatCount } from "../format-number.js";
import { levenshtein } from "../levenshtein.js";
import type { Adapter, AdapterContext, SourceResult } from "../types.js";

export const METAMASK_SOURCE = "MetaMask";
export const METAMASK_CONFIG_URL =
  "https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json";

/** Parsed eth-phishing-detect config.json. */
export interface MetaMaskList {
  readonly version: string | undefined;
  readonly tolerance: number;
  readonly blacklist: ReadonlySet<string>;
  readonly whitelist: ReadonlySet<string>;
  readonly fuzzylist: readonly string[];
}

/** Validates and indexes the raw config.json. Throws SourceFetchError on a bad shape. */
export function parseMetaMaskConfig(raw: unknown): MetaMaskList {
  if (!isRecord(raw)) throw new SourceFetchError(METAMASK_SOURCE, "Config is not a JSON object");
  const tolerance = raw["tolerance"];
  if (typeof tolerance !== "number" || !Number.isInteger(tolerance) || tolerance < 0) {
    throw new SourceFetchError(METAMASK_SOURCE, 'Field "tolerance" is missing or not a non-negative integer');
  }
  const lower = (list: string[]): string[] => list.map((d) => d.trim().toLowerCase());
  const version = raw["version"];
  return {
    version: typeof version === "number" || typeof version === "string" ? String(version) : undefined,
    tolerance,
    blacklist: new Set(lower(stringArray(METAMASK_SOURCE, raw["blacklist"], "blacklist"))),
    whitelist: new Set(lower(stringArray(METAMASK_SOURCE, raw["whitelist"], "whitelist"))),
    fuzzylist: lower(stringArray(METAMASK_SOURCE, raw["fuzzylist"], "fuzzylist")),
  };
}

/** Domain without its top level label and without a leading "www.", as eth-phishing-detect compares it. */
function fuzzyForm(domain: string): string {
  return domain.split(".").slice(0, -1).join(".").replace(/^www\./, "");
}

/**
 * Mirrors the order of MetaMask's PhishingDetector:
 * 1. Whitelist (domain or any parent) passes.
 * 2. Blacklist (domain or any parent) flags.
 * 3. If tolerance > 0, a fuzzylist entry within that edit distance flags as "fuzzy".
 */
export function matchMetaMask(domain: string, list: MetaMaskList): SourceResult {
  const allowed = findSelfOrParent(domain, list.whitelist);
  if (allowed !== undefined) {
    const blocked = findSelfOrParent(domain, list.blacklist);
    const detail =
      blocked === undefined
        ? `On whitelist as ${allowed}`
        : `On whitelist as ${allowed}, which overrides the blacklist entry ${blocked}`;
    return { source: METAMASK_SOURCE, status: "clear", detail };
  }

  const blocked = findSelfOrParent(domain, list.blacklist);
  if (blocked !== undefined) {
    const detail = blocked === domain ? `On blacklist as ${blocked}` : `Parent domain ${blocked} is on blacklist`;
    return { source: METAMASK_SOURCE, status: "flagged", detail, match: { type: "blocklist", entry: blocked } };
  }

  if (list.tolerance > 0) {
    const form = fuzzyForm(domain);
    for (const target of list.fuzzylist) {
      const distance = levenshtein(form, fuzzyForm(target));
      if (distance <= list.tolerance) {
        return {
          source: METAMASK_SOURCE,
          status: "flagged",
          detail: `Fuzzy match with ${target} (edit distance ${distance}, tolerance ${list.tolerance})`,
          match: { type: "fuzzy", entry: target },
        };
      }
    }
  }

  const version = list.version === undefined ? "" : `, config version ${list.version}`;
  return {
    source: METAMASK_SOURCE,
    status: "clear",
    detail: `Not on blacklist or fuzzylist (${formatCount(list.blacklist.size)} entries${version})`,
  };
}

/** Adapter that downloads the public eth-phishing-detect config and matches against it. */
export function metamaskAdapter(url: string = METAMASK_CONFIG_URL): Adapter {
  return {
    source: METAMASK_SOURCE,
    async check(domain: string, ctx: AdapterContext): Promise<SourceResult> {
      try {
        return await withHistory(matchMetaMask(domain, parseMetaMaskConfig(await fetchJson(METAMASK_SOURCE, url, ctx))), ctx.history);
      } catch (err) {
        return { source: METAMASK_SOURCE, status: "error", detail: describe(err) };
      }
    },
  };
}

