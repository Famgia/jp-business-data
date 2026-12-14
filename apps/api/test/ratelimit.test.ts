import { parseUtfKenAll } from "@jp-business-data/jp-postal";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { CacheStore } from "../src/cache.ts";
import type { Bindings, RateLimitLike } from "../src/env.ts";
import { isLimitedPath } from "../src/ratelimit.ts";
import { buildPostalSql } from "../src/postal-sql.ts";
import { createFakeD1, createFakeR2 } from "./fake-d1.ts";
import { CSV } from "./fixture.ts";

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

function fakeLimiter(allow: boolean): RateLimitLike & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    async limit({ key }) {
      keys.push(key);
      return { success: allow };
    },
  };
}

let base: Omit<Bindings, "POSTAL_LIMIT">;
let r2Reads: string[];

beforeAll(() => {
  const { db, exec } = createFakeD1();
  for (const statement of buildPostalSql(parseUtfKenAll(CSV, "2026-11"))) exec(statement);
  const r2 = createFakeR2({ "postal/postal-2026-11.csv": "zip\n1000001\n" });
  r2Reads = [];
  const get = r2.get.bind(r2);
  r2.get = async (key) => {
    r2Reads.push(key);
    return get(key);
  };
  base = { DB: db, POSTAL_VERSION: "2026-11", DOWNLOADS: r2 };
});

const D1_PATHS = [
  "/api/postal/v1/codes/1000001",
  "/api/postal/v1/prefectures",
  "/api/postal/v1/prefectures/13/cities",
  "/api/postal/v1/cities/13101/towns",
  "/api/postal/v1/cities/13101/buildings",
  "/api/postal/v1/search?q=千代田",
];

describe("isLimitedPath", () => {
  it("names the D1 routes only", () => {
    for (const path of D1_PATHS) expect(isLimitedPath(path.split("?")[0]!)).toBe(true);
    expect(isLimitedPath("/api/postal/v1/anything-new")).toBe(true); // a new postal route is limited by default
    expect(isLimitedPath("/api/postal/v1")).toBe(false);
    expect(isLimitedPath("/api/postal/v1/downloads")).toBe(false);
    expect(isLimitedPath("/api/postal/v1/downloads/postal-2026-11.csv")).toBe(false);
    expect(isLimitedPath("/api/countries/v1/items")).toBe(false);
  });
});

describe("D1 rate limit", () => {
  it("lets a request through and keys it by CF-Connecting-IP", async () => {
    const limiter = fakeLimiter(true);
    const app = createApp({ cacheStore: () => undefined });
    const res = await app.request("/api/postal/v1/codes/1000001", { headers: { "CF-Connecting-IP": "203.0.113.7" } }, { ...base, POSTAL_LIMIT: limiter });
    expect(res.status).toBe(200);
    expect(limiter.keys).toEqual(["203.0.113.7"]);
    await app.request("/api/postal/v1/codes/1000001", {}, { ...base, POSTAL_LIMIT: limiter });
    expect(limiter.keys[1]).toBe("unknown");
  });

  it("answers 429 with problem details and Retry-After on every D1 route", async () => {
    const app = createApp({ cacheStore: () => undefined });
    for (const path of D1_PATHS) {
      const res = await app.request(path, {}, { ...base, POSTAL_LIMIT: fakeLimiter(false) });
      expect(res.status).toBe(429);
      expect(res.headers.get("Retry-After")).toBe("60");
      expect(res.headers.get("Content-Type")).toBe("application/problem+json");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(await res.json()).toMatchObject({ type: "about:blank", title: "Too many requests", status: 429 });
    }
  });

  it("never stores a 429 in the edge cache", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    await app.request("/api/postal/v1/codes/1000001", {}, { ...base, POSTAL_LIMIT: fakeLimiter(false) });
    expect(store.keys).toHaveLength(0);
  });

  it("does not limit fixed lists, the postal description or downloads", async () => {
    const limiter = fakeLimiter(false);
    const app = createApp({ cacheStore: () => undefined });
    const env = { ...base, POSTAL_LIMIT: limiter };
    for (const path of [
      "/api/countries/v1/items/JP",
      "/api/prefectures/v1/items",
      "/api/postal/v1",
      "/api/postal/v1/downloads",
      "/api/postal/v1/downloads/postal-2026-11.csv",
    ]) {
      expect((await app.request(path, {}, env)).status).toBe(200);
    }
    expect(limiter.keys).toEqual([]);
  });

  it("does not count a request answered from the edge cache", async () => {
    const limiter = fakeLimiter(true);
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    const env = { ...base, POSTAL_LIMIT: limiter };
    await app.request("/api/postal/v1/codes/1000001", {}, env);
    const second = await app.request("/api/postal/v1/codes/1000001", {}, env);
    expect(second.headers.get("X-Cache")).toBe("HIT");
    expect(limiter.keys).toHaveLength(1);
    // even a blocked client still gets what is already cached
    const blocked = await app.request("/api/postal/v1/codes/1000001", {}, { ...base, POSTAL_LIMIT: fakeLimiter(false) });
    expect(blocked.status).toBe(200);
  });

  it("works without the binding", async () => {
    const app = createApp({ cacheStore: () => undefined });
    expect((await app.request("/api/postal/v1/codes/1000001", {}, base)).status).toBe(200);
  });
});

describe("download edge cache", () => {
  it("reads R2 once per data version, then serves from the cache", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    const path = "/api/postal/v1/downloads/postal-2026-11.csv";
    r2Reads.length = 0;
    const first = await app.request(path, {}, base);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe("zip\n1000001\n");
    expect(store.keys).toHaveLength(1);
    expect(store.keys[0]).toContain("/__cache/2026-11/");

    const second = await app.request(path, {}, base);
    expect(second.headers.get("X-Cache")).toBe("HIT");
    expect(second.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(await second.text()).toBe("zip\n1000001\n");
    expect(r2Reads).toHaveLength(1);

    const etag = first.headers.get("ETag")!;
    expect((await app.request(path, { headers: { "If-None-Match": etag } }, base)).status).toBe(304);
    expect(r2Reads).toHaveLength(1);

    // a new data version has its own cache entry
    await app.request(path, {}, { ...base, POSTAL_VERSION: "2026-12" });
    expect(store.keys).toHaveLength(2);
  });

  it("does not cache a missing file", async () => {
    const store = fakeStore();
    const app = createApp({ cacheStore: () => store });
    expect((await app.request("/api/postal/v1/downloads/nope.csv", {}, base)).status).toBe(404);
    expect(store.keys).toHaveLength(0);
  });
});
