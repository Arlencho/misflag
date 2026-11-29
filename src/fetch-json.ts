import { SourceFetchError } from "./errors.js";
import type { AdapterContext } from "./types.js";

/** GET a URL and parse JSON. Never includes the URL in errors, since it may hold an API key. */
export async function fetchJson(source: string, url: string, ctx: AdapterContext): Promise<unknown> {
  let res;
  try {
    res = await ctx.fetch(url, { signal: AbortSignal.timeout(ctx.timeoutMs), headers: { accept: "application/json" } });
  } catch (cause) {
    throw new SourceFetchError(source, `Request failed: ${describe(cause)}`, { cause });
  }
  if (!res.ok) throw new SourceFetchError(source, `HTTP ${res.status}`);
  try {
    return await res.json();
  } catch (cause) {
    throw new SourceFetchError(source, "Response was not valid JSON", { cause });
  }
}

/** Short, secret free description of an unknown error. */
export function describe(err: unknown): string {
  if (err instanceof Error) return err.name === "TimeoutError" ? "Timed out" : err.message;
  return String(err);
}

/** Narrows `value` to a string array or throws with the field name. */
export function stringArray(source: string, value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new SourceFetchError(source, `Field "${field}" is missing or not a list of strings`);
  }
  return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
