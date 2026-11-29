# Contributing to Misflag

Thanks for helping. Bug reports, wrong results and new list sources are all welcome through the issue templates.

## Development

```sh
npm ci
npm run build
npm test
```

Tests run with `node:test` on the compiled output in `dist/test`. They must never use the network. Every source is tested against a small local fixture in `test/fixtures`.

Misflag has zero runtime dependencies. Please keep it that way and use the Node standard library. A new dev dependency needs a reason in the pull request.

## Adding a list source

Before writing code, open a "New list source" issue and confirm that:

- The list is public or you have permission to query it.
- Its licence or terms allow automated lookups by a third party tool.
- It has a stable URL or API and a documented format.

Then:

1. Add `src/adapters/<name>.ts` with three parts. A `parse...` function that validates the raw response and throws `SourceFetchError` on a bad shape. A pure `match...` function that takes a normalised domain and the parsed list and returns `{ source, status, detail, match? }`. An adapter factory that fetches through the injected `ctx.fetch` and turns any failure into `status: "error"`.
2. Mirror the provider's own matching rules (parent domains, allow lists, wildcards) and link the code or docs you followed in a comment.
3. Add a synthetic fixture to `test/fixtures`. Do not copy real list data into the repo.
4. Add `test/<name>.test.ts` covering at least a direct flag, a parent domain flag, an allow or whitelist override if the list has one, a clear domain and a malformed response.
5. Register the adapter in `defaultAdapters` in `src/check.ts`. If the source is known but cannot be queried yet, add it to `UNCHECKED_SOURCES` with a short reason instead.
6. Update the sources table and "How matching works" in `README.md`.

Detail strings start with a capital letter and use a space as thousands separator, for example `120 529 entries`.

## Pull requests

- Keep changes small and focused.
- `npm ci`, `npm run build` and `npm test` must pass on Node 20 and 22.
- Never commit API keys or `.env` files. Use a placeholder in tests.

By contributing you agree that your contribution is licensed under the Apache License 2.0.
