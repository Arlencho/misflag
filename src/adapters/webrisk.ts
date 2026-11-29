import { SourceFetchError } from "../errors.js";
import { describe, fetchJson, isRecord } from "../fetch-json.js";
import type { Adapter, AdapterContext, SourceResult } from "../types.js";

export const WEBRISK_SOURCE = "Google Web Risk";
export const WEBRISK_ENDPOINT = "https://webrisk.googleapis.com/v1/uris:search";
export const WEBRISK_THREAT_TYPES = ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"] as const;

/** Builds the uris.search request URL. Exported for tests only; it contains the key, so never log it. */
export function webRiskUrl(domain: string, apiKey: string): string {
  const params = new URLSearchParams();
  for (const t of WEBRISK_THREAT_TYPES) params.append("threatTypes", t);
  params.set("uri", `http://${domain}/`);
  params.set("key", apiKey);
  return `${WEBRISK_ENDPOINT}?${params.toString()}`;
}

/** Interprets a uris.search response body. An empty object means no match. */
export function parseWebRiskResponse(raw: unknown): SourceResult {
  if (!isRecord(raw)) throw new SourceFetchError(WEBRISK_SOURCE, "Response is not a JSON object");
  const threat = raw["threat"];
  if (threat === undefined) return { source: WEBRISK_SOURCE, status: "clear", detail: "No match for the checked threat types" };
  if (!isRecord(threat) || !Array.isArray(threat["threatTypes"])) {
    throw new SourceFetchError(WEBRISK_SOURCE, 'Field "threat.threatTypes" is missing');
  }
  const types = threat["threatTypes"].filter((t): t is string => typeof t === "string");
  return { source: WEBRISK_SOURCE, status: "flagged", detail: `Listed as ${types.join(", ")}` };
}

/**
 * Google Web Risk uris.search. Without an API key it reports not_checked and makes no request.
 */
export function webRiskAdapter(apiKey: string | undefined): Adapter {
  return {
    source: WEBRISK_SOURCE,
    async check(domain: string, ctx: AdapterContext): Promise<SourceResult> {
      if (apiKey === undefined || apiKey === "") {
        return { source: WEBRISK_SOURCE, status: "not_checked", detail: "Set MISFLAG_WEBRISK_KEY to enable" };
      }
      try {
        return parseWebRiskResponse(await fetchJson(WEBRISK_SOURCE, webRiskUrl(domain, apiKey), ctx));
      } catch (err) {
        return { source: WEBRISK_SOURCE, status: "error", detail: describe(err) };
      }
    },
  };
}
