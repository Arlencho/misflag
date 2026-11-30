import { checkDomain, defaultAdapters } from "./check.js";
import { InvalidDomainError } from "./errors.js";
import { formatTable } from "./format.js";
import type { Adapter, FetchLike, HistoryLookup } from "./types.js";
import { VERSION } from "./version.js";

export const EXIT_CLEAR = 0;
export const EXIT_FLAGGED = 1;
export const EXIT_ERROR = 2;

export const USAGE = `Usage: misflag check <domain> [--json] [--history]

Checks public wallet and browser blocklists for a domain.

Options:
  --history   Look up when matching list entries were added
  --json      Print the full report as JSON
  --help      Show this help
  --version   Show the version

Environment:
  MISFLAG_WEBRISK_KEY   Google Web Risk API key (optional)

Exit codes: 0 clear, 1 flagged, 2 error or invalid input.`;

export interface CliDeps {
  readonly fetch: FetchLike;
  readonly history?: HistoryLookup;
  readonly now: () => Date;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  /** Override the source set, for tests. Defaults to defaultAdapters(). */
  readonly adapters?: readonly Adapter[];
}

/** Runs the CLI and returns the exit code. Does no IO except through `deps`. */
export async function run(argv: readonly string[], deps: CliDeps): Promise<number> {
  const args = argv.filter((a) => !a.startsWith("--"));
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const known = new Set(["--json", "--history", "--help", "--version"]);

  if (flags.has("--help")) {
    deps.stdout(USAGE);
    return EXIT_CLEAR;
  }
  if (flags.has("--version")) {
    deps.stdout(VERSION);
    return EXIT_CLEAR;
  }
  const unknown = [...flags].filter((f) => !known.has(f));
  if (unknown.length > 0 || args[0] !== "check" || args.length !== 2 || args[1] === undefined) {
    if (unknown.length > 0) deps.stderr(`Unknown option: ${unknown.join(", ")}`);
    deps.stderr(USAGE);
    return EXIT_ERROR;
  }

  const adapters = deps.adapters ?? defaultAdapters({ webRiskKey: deps.env["MISFLAG_WEBRISK_KEY"] });
  try {
    const report = await checkDomain(args[1], { fetch: deps.fetch, now: deps.now, adapters, history: flags.has("--history") ? deps.history : undefined });
    deps.stdout(flags.has("--json") ? JSON.stringify(report, null, 2) : formatTable(report));
    return report.summary.status === "flagged" ? EXIT_FLAGGED : report.summary.status === "error" ? EXIT_ERROR : EXIT_CLEAR;
  } catch (err) {
    if (err instanceof InvalidDomainError) {
      deps.stderr(err.message);
      return EXIT_ERROR;
    }
    throw err;
  }
}
