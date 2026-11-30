export type { Adapter, AdapterContext, CheckStatus, FetchLike, ListMatch, MatchType, SourceResult } from "./types.js";
export { InvalidDomainError, SourceFetchError } from "./errors.js";
export { domainAndParents, findSelfOrParent, normaliseDomain } from "./domain.js";
export { levenshtein } from "./levenshtein.js";
export {
  METAMASK_CONFIG_URL,
  METAMASK_SOURCE,
  matchMetaMask,
  metamaskAdapter,
  parseMetaMaskConfig,
  type MetaMaskList,
} from "./adapters/metamask.js";
export {
  POLKADOT_LIST_URL,
  POLKADOT_SOURCE,
  matchPolkadot,
  parsePolkadotList,
  polkadotAdapter,
  type PolkadotList,
} from "./adapters/polkadot.js";
export { WEBRISK_SOURCE, WEBRISK_THREAT_TYPES, parseWebRiskResponse, webRiskAdapter } from "./adapters/webrisk.js";
export { UNCHECKED_SOURCES, uncheckedAdapter } from "./adapters/unchecked.js";
export {
  checkDomain,
  defaultAdapters,
  summarise,
  type CheckOptions,
  type CheckReport,
  type DefaultAdapterOptions,
  type OverallStatus,
} from "./check.js";
export { formatTable, summaryLine } from "./format.js";
export { VERSION } from "./version.js";

export { createHistoryLookup, lookupHistory, type HistorySource } from "./history.js";
export type { FirstSeen, HistoryLookup } from "./types.js";
