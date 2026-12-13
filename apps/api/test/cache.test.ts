import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { type CacheStore, etagMatches, policyFor } from "../src/cache.ts";
import type { Bindings } from "../src/env.ts";
import { createFakeD1, createFakeR2 } from "./fake-d1.ts";

/** A Map-backed stand-in for caches.default. */
function fakeStore(): CacheStore & { keys: string[] } {
  const entries = new Map<string, { body: string; status: number; headers: [string, string][] }>();
  return {
    get keys() {
      return [...entries.keys()];
    },
    async match(request) {
      const entry = entries.get(request.url);
      return entry && new Response(entry.body, { status: entry.status, headers: entry.headers });
    },
    async put(request, response) {
      entries.set(request.url, { body: await response.text(), status: response.status, headers: [...response.headers] });
    },
  };
}

const env = (postalVersion: string): Bindings => ({
  DB: createFakeD1().db,
  DOWNLOADS: createFakeR2({}),
  POSTAL_VERSION: postalVersion,
});

describe("policyFor", () => {
  it("gives short times to search, long times to fixed lists, none to file streams", () => {
    expect(policyFor("/api/postal/v1/search")).toEqual({ maxAge: 60, sMaxAge: 3600 });
    expect(policyFor("/api/countries/v1/items")).toEqual({ maxAge: 86400, sMaxAge: 604800 });
    expect(policyFor("/api/postal/v1/codes/1000001")).toEqual({ maxAge: 3600, sMaxAge: 86400 });
    expect(policyFor("/api/postal/v1/downloads")).toEqual({ maxAge: 300, sMaxAge: 300 });
    expect(policyFor("/api/postal/v1/downloads/a.csv")).toBeUndefined();
    expect(policyFor("/other")).toBeUndefined();
    expect(policyFor("/api/unknown/v1/items")).toBeUndefined();
  });
});

describe("etagMatches", () => {
  it("compares weakly and understands lists and *", () => {
    expect(etagMatches('"a"', '"a"')).toBe(true);
    expect(etagMatches('W/"a", "b"', '"a"')).toBe(true);
    expect(etagMatches("*", '"a"')).toBe(true);
    expect(etagMatches('"b"', '"a"')).toBe(false);
    expect(etagMatches(undefined, '"a"')).toBe(false);
  });
});

describe("edge cache", () => {
  it("sets Cache-Control, ETag and the data version", async () => {
    const app = createApp({ cacheStore: () => undefined });
    const res = await app.request("/api/countries/v1/items/JP", {}, env("2026-11"));
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=86400, s-maxage=604800");
    expect(res.headers.get("X-Data-Version")).toMatch(/^cldr-/);
    expect(res.headers.get("ETag")).toMatch(/^"cldr-[^"]+-[0-9a-f]{16}"$/);
  });

  it("stores a 200 once, then serves it from the cache and answers If-None-Match with 304", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    const first = await app.request("/api/countries/v1/items/JP", {}, env("2026-11"));
    expect(first.headers.get("X-Cache")).toBeNull();
    expect(store.keys).toHaveLength(1);

    const second = await app.request("/api/countries/v1/items/JP", {}, env("2026-11"));
    expect(second.headers.get("X-Cache")).toBe("HIT");
    expect(await second.json()).toEqual(await first.json());

    const third = await app.request(
      "/api/countries/v1/items/JP",
      { headers: { "If-None-Match": first.headers.get("ETag")! } },
      env("2026-11"),
    );
    expect(third.status).toBe(304);
    expect(await third.text()).toBe("");
  });

  it("returns 304 on the first request too when the ETag already matches", async () => {
    const app = createApp({ cacheStore: () => undefined });
    const etag = (await app.request("/api/languages/v1/items/ja", {}, env("x"))).headers.get("ETag")!;
    const res = await app.request("/api/languages/v1/items/ja", { headers: { "If-None-Match": etag } }, env("x"));
    expect(res.status).toBe(304);
  });

  it("puts the data version in the key: a new postal version does not meet old entries", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    await app.request("/api/postal/v1", {}, env("2026-11"));
    const next = await app.request("/api/postal/v1", {}, env("2026-12"));
    expect(next.headers.get("X-Cache")).toBeNull();
    expect((await next.json() as { version: string }).version).toBe("2026-12");
    expect(store.keys).toHaveLength(2);
    expect(store.keys[0]).toContain("/2026-11/");
    expect(store.keys[1]).toContain("/2026-12/");
  });

  it("does not cache errors or non-GET requests", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    await app.request("/api/countries/v1/items/XX", {}, env("2026-11"));
    await app.request("/api/countries/v1/items/JP", { method: "POST" }, env("2026-11"));
    expect(store.keys).toHaveLength(0);
  });

  it("treats query strings in a stable order", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    const e = env("2026-11");
    await app.request("/api/postal/v1/search?q=a1&limit=2", {}, e);
    await app.request("/api/postal/v1/search?limit=2&q=a1", {}, e);
    expect(store.keys).toHaveLength(1);
  });
});
