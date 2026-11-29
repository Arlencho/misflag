import { domainToASCII } from "node:url";
import { InvalidDomainError } from "./errors.js";

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Turns user input such as "https://WWW.Example.com:8080/path" into a bare,
 * lowercase, punycode domain ("example.com"). Throws InvalidDomainError when
 * the result is not a plausible registrable domain name.
 */
export function normaliseDomain(input: string): string {
  let host = input.trim();
  if (host === "") throw new InvalidDomainError(input, "empty input");

  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ""); // Scheme
  host = host.replace(/^\/\//, ""); // Protocol relative
  host = host.split(/[/?#]/, 1)[0] ?? ""; // Path, query, fragment
  const at = host.lastIndexOf("@");
  if (at !== -1) host = host.slice(at + 1); // User info
  if (host.startsWith("[")) throw new InvalidDomainError(input, "IP addresses are not supported");
  host = host.replace(/:\d*$/, ""); // Port
  host = host.replace(/\.$/, ""); // Trailing root dot
  host = host.toLowerCase();

  const ascii = domainToASCII(host);
  if (ascii === "") throw new InvalidDomainError(input, "not a valid host name");
  host = ascii;

  if (host.startsWith("www.") && host.split(".").length > 2) host = host.slice(4);

  if (IPV4.test(host)) throw new InvalidDomainError(input, "IP addresses are not supported");
  if (host.length > 253) throw new InvalidDomainError(input, "longer than 253 characters");
  const labels = host.split(".");
  if (labels.length < 2) throw new InvalidDomainError(input, "needs at least one dot, for example example.com");
  for (const label of labels) {
    if (!LABEL.test(label)) throw new InvalidDomainError(input, `bad label "${label}"`);
  }
  if (/^\d+$/.test(labels[labels.length - 1] ?? "")) {
    throw new InvalidDomainError(input, "top level domain cannot be numeric");
  }
  return host;
}

/**
 * The domain itself followed by each parent, most specific first.
 * "a.b.example.com" gives ["a.b.example.com", "b.example.com", "example.com", "com"].
 */
export function domainAndParents(domain: string): string[] {
  const labels = domain.split(".");
  return labels.map((_, i) => labels.slice(i).join("."));
}

/** First entry of `domainAndParents(domain)` that is in `list`, or undefined. */
export function findSelfOrParent(domain: string, list: ReadonlySet<string>): string | undefined {
  return domainAndParents(domain).find((candidate) => list.has(candidate));
}
