import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { METAMASK_CONFIG_URL } from "../src/adapters/metamask.js";
import { POLKADOT_LIST_URL } from "../src/adapters/polkadot.js";
import type { FetchLike } from "../src/types.js";

/** Compiled tests live in dist/test, fixtures stay in test/fixtures. */
const FIXTURES = fileURLToPath(new URL("../../test/fixtures/", import.meta.url));

export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(`${FIXTURES}${name}`, "utf8"));
}

/** A fetch that serves the local fixtures and fails on any other URL. Records every call. */
export function fixtureFetch(): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const routes: Record<string, string> = {
    [METAMASK_CONFIG_URL]: "metamask-config.json",
    [POLKADOT_LIST_URL]: "polkadot-all.json",
  };
  const fn = async (input: string) => {
    calls.push(input);
    const file = routes[input];
    if (file === undefined) throw new Error(`Unexpected request in test: ${input}`);
    const body = fixture(file);
    return { ok: true, status: 200, json: async () => body };
  };
  return Object.assign(fn, { calls });
}

export const FIXED_NOW = (): Date => new Date("2026-01-02T03:04:05.000Z");
