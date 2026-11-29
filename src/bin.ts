#!/usr/bin/env node
import { createHistoryLookup } from "./history.js";
import { run } from "./cli.js";

run(process.argv.slice(2), {
  fetch: (input, init) => fetch(input, init),
  now: () => new Date(),
  env: process.env,
  history: createHistoryLookup(),
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(`Unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  },
);
