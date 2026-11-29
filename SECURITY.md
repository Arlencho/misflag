# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub private vulnerability reporting. Open the repository's Security tab and choose "Report a vulnerability".

Do not open a public issue for a security problem. There is no email address for reports.

Useful details:

- The affected version or commit
- Steps to reproduce
- The impact you see, for example a domain reported as clear when a checked list flags it, or an API key showing up in output

## Scope

In scope:

- Code in this repository, including the CLI and library
- Matching bugs that make Misflag report a flagged domain as clear
- Leaks of `MISFLAG_WEBRISK_KEY` or other secrets

Out of scope:

- The content of third party lists. Report wrong entries to the list's maintainers.

## Supported versions

Only the latest release gets fixes.
