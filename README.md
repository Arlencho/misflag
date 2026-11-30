# Misflag

See which list flagged your domain, and when.

Misflag is an open-source checker for crypto teams. Give it a domain and it tells you which public wallet and browser blocklists flag it, which list entry matched, and which sources it did not check.

It is a small command line tool and a TypeScript library with zero runtime dependencies.

## Status

Misflag is early, at v0.1. Today it checks the public MetaMask and Polkadot.js lists, and it also checks Google Web Risk if you give it an API key. Next we want to show when an entry was added to a list, and to check more lists once their terms allow it.

## Install

You need Node.js 20 or later and git. Misflag is not on npm yet. The npm package comes later, and until then you can install it from GitHub or run it from a clone.

To install the `misflag` command from GitHub, first pack the repository into a tarball and then install that file. The `prepare` script builds the code during the first step.

```sh
npm pack --allow-git=all github:Arlencho/misflag
npm install -g ./misflag-0.1.0.tgz
misflag check example.com
```

npm 12 refuses to fetch from git unless you pass `--allow-git`. The tarball name includes the version, so if `npm pack` prints a different name, use that one. Recent npm releases may warn during the install that the `prepare` script is not allowed to run. You can ignore this because the tarball is already built.

The shorter `npm install -g github:Arlencho/misflag` does not work as written yet. npm 10 and 11 stop with a "not found" error for `tsc` because they run the build without installing the TypeScript compiler next to it, and npm 12 refuses the git fetch. Adding `--allow-git=all` makes the one step form work on npm 12 only, so use the two commands above if you are unsure of your version.

To run Misflag from a clone instead:

```sh
git clone https://github.com/Arlencho/misflag.git
cd misflag
npm ci
npm run build
node dist/src/bin.js check example.com
```

A clone does not put `misflag` on your PATH, so use `node dist/src/bin.js` wherever the examples below say `misflag`.

## Usage

```sh
misflag check <domain> [--json]
```

The domain can be pasted as a URL. `https://www.Example.com:8443/path` is checked as `example.com`.

```text
$ misflag check example.com
Domain   example.com
Checked  2026-11-29T22:50:49.851Z

Source           Status       Detail
---------------  -----------  ------
MetaMask         Clear        Not on blacklist or fuzzylist (120 529 entries, config version 2)
Polkadot.js      Clear        Not on deny list (54 863 entries)
Google Web Risk  Not checked  Set MISFLAG_WEBRISK_KEY to enable
Blockaid         Not checked  No access yet
Phantom          Not checked  Licence unclear
ChainPatrol      Not checked  Terms to confirm
ScamSniffer      Not checked  Planned

example.com is clear on 2 of 2 checked lists. 5 sources not checked.
```

`--json` prints the same report as JSON, with `domain`, `checkedAt` (UTC, ISO 8601), one entry per source (`source`, `status`, `detail` and, when flagged, `match`) and a `summary`.

Exit codes:

| Code | Meaning |
| ---- | ------- |
| 0 | Clear on every list that was checked |
| 1 | Flagged by at least one list |
| 2 | Error, for example invalid input or a list that could not be fetched |

A flag always wins, so a run where one list flags the domain and another fails to load exits with 1.

### Library

```ts
import { checkDomain, defaultAdapters } from "misflag";

const report = await checkDomain("example.com", {
  fetch,
  now: () => new Date(),
  adapters: defaultAdapters({ webRiskKey: process.env.MISFLAG_WEBRISK_KEY }),
});
console.log(report.summary.status); // "flagged" | "clear" | "error"
```

Every adapter returns `{ source, status, detail }` where `status` is `flagged`, `clear`, `not_checked` or `error`.

## Sources

| Source | Status in v0.1 | What Misflag reads |
| ------ | -------------- | ------------------ |
| MetaMask | Checked | The public [eth-phishing-detect](https://github.com/MetaMask/eth-phishing-detect) `src/config.json` (blacklist, whitelist, fuzzylist, tolerance) |
| Polkadot.js | Checked | The public [polkadot-js/phishing](https://github.com/polkadot-js/phishing) `all.json` (allow, deny) |
| Google Web Risk | Optional | The Web Risk `uris.search` API, only when you set `MISFLAG_WEBRISK_KEY` |
| Blockaid | Not checked | No access yet |
| Phantom | Not checked | Licence unclear |
| ChainPatrol | Not checked | Terms to confirm |
| ScamSniffer | Not checked | Planned |

Sources that are not checked always appear in the output, so a clear result never implies coverage Misflag does not have.

Limits to keep in mind:

- The MetaMask wallet itself uses a hosted list that MetaMask builds from this config and other feeds. A domain that is clear in the public config can still be blocked in the wallet.
- Polkadot.js path entries (`denySub`, for example a single account on a social site) are not used.
- Lists change often. A result is only true for the time shown in `Checked`.
- "When" in v0.1 means when the check ran. Showing when an entry was added to a list is planned.

### Google Web Risk

Set `MISFLAG_WEBRISK_KEY` to a Google Cloud API key with the Web Risk API enabled. Misflag queries the threat types `MALWARE`, `SOCIAL_ENGINEERING` and `UNWANTED_SOFTWARE`. The key is only sent to Google and never printed. Google's terms and billing apply to your key. Without a key, Web Risk shows as not checked and no request is made.

## How matching works

Input is normalised first. Misflag strips the scheme, user info, path, query, port, trailing dot and one leading `www.`, lowercases the rest and converts international names to punycode with `node:url` `domainToASCII`. IP addresses, single label names and malformed labels are rejected.

MetaMask, following the order used by MetaMask's own phishing detector:

1. If the domain or any parent domain is on the whitelist, the result is clear.
2. If the domain or any parent domain is on the blacklist, the result is flagged. A blacklist entry for `example.com` flags `login.example.com`, not the other way round.
3. If `tolerance` is above 0, the domain without its top level label is compared to each fuzzylist entry without its top level label. An edit distance (Levenshtein) within `tolerance` is flagged with a separate fuzzy detail, for example `Fuzzy match with opensea.io (edit distance 1, tolerance 1)`. In JSON, `match.type` is `fuzzy` instead of `blocklist`.

Polkadot.js:

1. If the domain or any parent domain is on the deny list, the result is flagged.
2. An allow entry overrides that only when it is at least as specific as the deny entry. Allow `github.io` does not hide deny `evil.github.io`, but allow `good.example.com` overrides deny `example.com` for `good.example.com` and its subdomains. Allow entries written as `*.host` count as `host`.

Because `www.` is stripped, an entry that lists only `www.example.com` is not matched when you check `example.com`.

## Privacy

Misflag has no telemetry. The CLI downloads the two public list files from `raw.githubusercontent.com` on each run and, only with a key, sends the checked domain to Google Web Risk. Nothing else leaves your machine.

## Abuse note

Misflag reports public list data. It does not judge whether a domain is safe and it does not change any list. Each list's maintainers decide what goes on it and what comes off. If you think an entry is wrong, use that list's own process and include the evidence they ask for.

Misflag is not affiliated with any wallet or list provider. Names are used only to identify the lists that are checked.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a list source. Security reports go through [SECURITY.md](SECURITY.md).

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
