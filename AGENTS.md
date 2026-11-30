# AGENTS.md

Conventions for anyone changing this repository.

## Stack and commands
- TypeScript, Node 20 or newer, ESM, zero runtime dependencies (dev only: typescript, @types/node)
- Install with `npm ci`, build with `npm run build`, test with `npm test` (node:test on the compiled output)
- Tests use local fixtures only. No network in tests
- CI runs build and tests on Node 20 and 22. Keep both green

## Product rules
- Positioning: "See which list flagged your domain, and when." Never write "get unflagged" or anything that sounds like a removal service
- Every result lists every source, including those not checked, with an honest reason. Never imply coverage the tool does not have (Blockaid is not checked)
- No telemetry. The CLI only contacts the list sources it reads
- Times shown to people use Europe/Stockholm. JSON uses ISO 8601 UTC

## Writing rules
- Write so the text reads like a fluent human maintainer wrote it. Prefer short connected prose over fragmented bullet lists, and smooth any mechanical sounding doc text you touch
- No filler intros or outros, no "it is worth noting" and no padding lists out to three. Avoid words like seamless, robust, leverage, comprehensive and delve
- No emoji, no bold on every line and no heading for every two sentences
- No em dash, no en dash and no " -- " in code, comments, docs, commits or PR text
- No AI model or vendor names in commits, PR text, issues or code comments, and no Co-Authored-By trailers
- Commit as Arlen Rios with the GitHub noreply address already in git config. Never use a personal email
- List items start with a capital letter. Numbers in human output use a space as thousands separator
