import type { MiddlewareHandler } from "hono";
import { dataVersion, isDataset } from "./datasets.ts";
import type { Bindings } from "./env.ts";

/** The part of the Workers Cache API we use (`caches.default`). */
export interface CacheStore {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

/** Seconds: `maxAge` for browsers, `sMaxAge` for the Cloudflare edge (RFC 9111). */
export interface CachePolicy {
  maxAge: number;
  sMaxAge: number;
}

/**
 * Cache rules by path. The data version is part of the edge cache key and the ETag, so a new
 * monthly version never meets old entries; the times below only bound how long a re-published
 * file of the SAME version can stay stale.
 */
export function policyFor(pathname: string): CachePolicy | undefined {
  const match = /^\/api\/([a-z]+)\/v\d+(\/.*)?$/.exec(pathname);
  if (!match || !isDataset(match[1]!)) return undefined;
  const rest = match[2] ?? "";
  if (rest.startsWith("/downloads/")) return undefined; // file streams are handled by the downloads route
  if (rest === "/downloads") return { maxAge: 300, sMaxAge: 300 }; // the R2 listing changes without a data version
  if (rest === "/search") return { maxAge: 60, sMaxAge: 3600 };
  if (match[1] === "postal") return { maxAge: 3600, sMaxAge: 86400 };
  return { maxAge: 86400, sMaxAge: 604800 }; // fixed lists bundled in the Worker
}

const cacheControl = (policy: CachePolicy): string => `public, max-age=${policy.maxAge}, s-maxage=${policy.sMaxAge}`;

async function etagOf(version: string, body: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `"${version}-${hex}"`;
}

/** If-None-Match (RFC 9110): true when it names our ETag (weak comparison) or is "*". */
export function etagMatches(header: string | undefined, etag: string | null): boolean {
  if (!header || !etag) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag);
}

function notModified(from: Response): Response {
  const headers = new Headers();
  for (const name of ["ETag", "Cache-Control", "X-Data-Version"]) {
    const value = from.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(null, { status: 304, headers });
}

export const defaultStore = (): CacheStore | undefined => (globalThis as { caches?: { default?: CacheStore } }).caches?.default;

/**
 * GET responses of the datasets: sets Cache-Control, ETag and X-Data-Version, answers If-None-Match with 304,
 * and keeps the 200 in the edge cache under a key that contains the data version.
 */
export function edgeCache(getStore: () => CacheStore | undefined = defaultStore): MiddlewareHandler<{ Bindings: Bindings }> {
  return async (c, next) => {
    if (c.req.method !== "GET") return next();
    const url = new URL(c.req.url);
    const policy = policyFor(url.pathname);
    const dataset = url.pathname.split("/")[2] ?? "";
    if (!policy || !isDataset(dataset)) return next();

    const version = dataVersion(dataset, c.env);
    const store = getStore();
    const params = [...url.searchParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const key = new Request(`${url.origin}/__cache/${version}${url.pathname}?${new URLSearchParams(params)}`);
    const ifNoneMatch = c.req.header("If-None-Match");

    const hit = await store?.match(key);
    if (hit) {
      if (etagMatches(ifNoneMatch, hit.headers.get("ETag"))) return notModified(hit);
      const headers = new Headers(hit.headers);
      headers.set("X-Cache", "HIT");
      return new Response(hit.body, { status: hit.status, headers });
    }

    await next();
    if (c.res.status !== 200) return;
    const body = await c.res.text();
    const headers = new Headers(c.res.headers);
    headers.set("Cache-Control", cacheControl(policy));
    headers.set("ETag", await etagOf(version, body));
    headers.set("X-Data-Version", version);
    const fresh = new Response(body, { status: 200, headers });

    if (store) {
      const write = store.put(key, fresh.clone());
      try {
        c.executionCtx.waitUntil(write);
      } catch {
        await write; // no ExecutionContext (tests): wait for it here
      }
    }
    c.res = etagMatches(ifNoneMatch, headers.get("ETag")) ? notModified(fresh) : fresh;
  };
}
