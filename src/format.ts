import type { CheckReport } from "./check.js";
import type { CheckStatus } from "./types.js";

const STATUS_LABEL: Record<CheckStatus, string> = {
  flagged: "Flagged",
  clear: "Clear",
  not_checked: "Not checked",
  error: "Error",
};

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One line verdict, for example "example.com is clear on 2 of 2 checked lists. 5 sources not checked." */
export function summaryLine(report: CheckReport): string {
  const { flagged, clear, errors, notChecked, status } = report.summary;
  const checked = flagged + clear + errors;
  const tail = notChecked > 0 ? ` ${plural(notChecked, "source")} not checked.` : "";
  if (status === "flagged") {
    const names = report.results.filter((r) => r.status === "flagged").map((r) => r.source).join(", ");
    return `${report.domain} is flagged by ${flagged} of ${checked} checked lists (${names}).${tail}`;
  }
  if (status === "error") {
    return `${report.domain} could not be fully checked. ${plural(errors, "list")} failed, clear on ${clear} of ${checked}.${tail}`;
  }
  return `${report.domain} is clear on ${clear} of ${checked} checked lists.${tail}`;
}

function stockholm(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).format(new Date(iso)) + " Europe/Stockholm";
}

/** Aligned plain text table plus the summary line. */
export function formatTable(report: CheckReport): string {
  const header = ["Source", "Status", "Detail"] as const;
  const rows = report.results.map((r) => [r.source, STATUS_LABEL[r.status], r.detail + (r.firstSeen === undefined ? "" : r.firstSeen.status === "available"
    ? `; Added ${stockholm(r.firstSeen.date)} in commit ${r.firstSeen.commit.slice(0, 7)} (${r.firstSeen.url})`
    : `; Not available: ${r.firstSeen.reason}`)] as const);
  const w0 = Math.max(header[0].length, ...rows.map((r) => r[0].length));
  const w1 = Math.max(header[1].length, ...rows.map((r) => r[1].length));
  const line = (r: readonly [string, string, string]): string =>
    `${r[0].padEnd(w0)}  ${r[1].padEnd(w1)}  ${r[2]}`.trimEnd();
  return [
    `Domain   ${report.domain}`,
    `Checked  ${stockholm(report.checkedAt)}`,
    "",
    line(header),
    line(["-".repeat(w0), "-".repeat(w1), "-".repeat(header[2].length)]),
    ...rows.map(line),
    "",
    summaryLine(report),
  ].join("\n");
}
