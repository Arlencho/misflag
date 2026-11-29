import type { Adapter, SourceResult } from "../types.js";

/** Sources Misflag knows about but does not query yet, with the reason. */
export const UNCHECKED_SOURCES: readonly { readonly source: string; readonly reason: string }[] = [
  { source: "Blockaid", reason: "No access yet" },
  { source: "Phantom", reason: "Licence unclear" },
  { source: "ChainPatrol", reason: "Terms to confirm" },
  { source: "ScamSniffer", reason: "Planned" },
];

/** Adapter that always reports not_checked, so output never implies coverage it lacks. */
export function uncheckedAdapter(source: string, reason: string): Adapter {
  const result: SourceResult = { source, status: "not_checked", detail: reason };
  return { source, check: async () => result };
}
