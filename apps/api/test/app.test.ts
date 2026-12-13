import { parseUtfKenAll } from "@jp-business-data/jp-postal";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { Bindings } from "../src/env.ts";
import { buildPostalSql } from "../src/postal-sql.ts";
import { createFakeD1, createFakeR2 } from "./fake-d1.ts";
import { CSV } from "./fixture.ts";

const app = createApp({ cacheStore: () => undefined }); // no edge cache here; see cache.test.ts
let env: Bindings;

beforeAll(() => {
  const { db, exec } = createFakeD1();
  for (const statement of buildPostalSql(parseUtfKenAll(CSV, "2026-11"))) exec(statement);
  env = {
    DB: db,
    POSTAL_VERSION: "2026-11",
    DOWNLOADS: createFakeR2({ "postal/postal-2026-11.csv": "zip\n1000001\n", "countries/countries-cldr-48.0.json": "{}" }),
  };
});

const get = (path: string, headers?: Record<string, string>) => app.request(path, { headers }, env);
const json = async (path: string) => (await get(path)).json() as Promise<any>;

describe("fixed lists", () => {
  it("describes a dataset", async () => {
    const body = await json("/api/countries/v1");
    expect(body).toMatchObject({ dataset: "countries", standard: "ISO 3166-1 alpha-2" });
    expect(body.count).toBeGreaterThan(240);
  });
  it("gets an item, case-insensitively", async () => {
    const res = await get("/api/countries/v1/items/jp");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ code: "JP", label: { ja: "日本", vi: "Nhật Bản", en: "Japan" } });
  });
  it("adds minor units to currencies", async () => {
    expect((await json("/api/currencies/v1/items/JPY")).minorUnits).toBe(0);
    expect((await json("/api/currencies/v1/items/USD")).minorUnits).toBe(2);
  });
  it("lists the 47 prefectures and the languages", async () => {
    expect((await json("/api/prefectures/v1/items")).items).toHaveLength(47);
    expect((await json("/api/languages/v1/items/zh-Hans")).code).toBe("zh-Hans");
  });
  it("answers an unknown code with problem details (RFC 9457)", async () => {
    const res = await get("/api/countries/v1/items/XX");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("application/problem+json");
    expect(await res.json()).toMatchObject({ type: "about:blank", title: "Not found", status: 404 });
  });
  it("answers an unknown path with problem details", async () => {
    const res = await get("/api/nothing/v1");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("application/problem+json");
  });
});

describe("postal", () => {
  it("looks a code up, with or without the hyphen", async () => {
    for (const code of ["1000001", "100-0001"]) {
      const body = await json(`/api/postal/v1/codes/${code}`);
      expect(body.version).toBe("2026-11");
      expect(body.records).toEqual([
        {
          zip: "1000001",
          prefecture: { code: "13", name: "東京都", kana: "トウキョウト" },
          city: { code: "13101", name: "千代田区", kana: "チヨダク" },
          town: "千代田",
          townKana: "チヨダ",
          note: "",
        },
      ]);
    }
  });
  it("gives an empty town for the 'not listed' row", async () => {
    expect((await json("/api/postal/v1/codes/1000000")).records[0].town).toBe("");
  });
  it("rejects a bad code and a missing one", async () => {
    expect((await get("/api/postal/v1/codes/12")).status).toBe(400);
    expect((await get("/api/postal/v1/codes/9999999")).status).toBe(404);
  });
  it("walks prefecture -> cities -> towns", async () => {
    expect((await json("/api/postal/v1/prefectures")).prefectures.map((p: any) => p.code)).toEqual(["01", "13"]);
    expect((await json("/api/postal/v1/prefectures/13/cities")).cities.map((c: any) => c.code)).toEqual(["13101", "13102"]);
    const towns = (await json("/api/postal/v1/cities/13101/towns")).towns;
    expect(towns.map((t: any) => t.zip)).toEqual(["1000001", "1000004", "1000000"]);
    expect(towns[1]).toEqual({ zip: "1000004", town: "大手町", townKana: "オオテマチ", note: "次のビルを除く" });
    expect((await get("/api/postal/v1/prefectures/99/cities")).status).toBe(404);
    expect((await get("/api/postal/v1/prefectures/9/cities")).status).toBe(400);
    expect((await get("/api/postal/v1/cities/99999/towns")).status).toBe(404);
  });
  it("searches in kanji, hiragana and by zip prefix", async () => {
    const zips = async (q: string) => (await json(`/api/postal/v1/search?q=${encodeURIComponent(q)}`)).records.map((r: any) => r.zip);
    expect(await zips("東京都 千代田 大手町")).toEqual(["1000004"]);
    expect(await zips("ちよだ")).toEqual(["1000001", "1000004", "1000000"]);
    expect(await zips("おおどおり")).toEqual(["0600042", "0640820"]);
    expect(await zips("100-00")).toEqual(["1000001", "1000004", "1000000"]);
    expect(await zips("%%")).toEqual([]);
  });
  it("limits and validates the search", async () => {
    expect((await json("/api/postal/v1/search?q=千代田&limit=1")).records).toHaveLength(1);
    expect((await get("/api/postal/v1/search?q=a")).status).toBe(400);
    expect((await get("/api/postal/v1/search")).status).toBe(400);
    expect((await get("/api/postal/v1/search?q=千代田&limit=0")).status).toBe(400);
    expect((await get("/api/postal/v1/search?q=千代田&limit=101")).status).toBe(400);
  });
});

describe("downloads", () => {
  it("lists the files of a dataset", async () => {
    expect(await json("/api/postal/v1/downloads")).toEqual({
      dataset: "postal",
      files: [
        { name: "postal-2026-11.csv", size: 12, uploaded: "2026-12-01T00:00:00.000Z", url: "/api/postal/v1/downloads/postal-2026-11.csv" },
      ],
    });
  });
  it("serves a file with its type and ETag, and answers If-None-Match with 304", async () => {
    const res = await get("/api/postal/v1/downloads/postal-2026-11.csv");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(await res.text()).toBe("zip\n1000001\n");
    const etag = res.headers.get("ETag")!;
    expect((await get("/api/postal/v1/downloads/postal-2026-11.csv", { "If-None-Match": etag })).status).toBe(304);
  });
  it("404s for a missing or odd file name", async () => {
    expect((await get("/api/postal/v1/downloads/nope.csv")).status).toBe(404);
    expect((await get("/api/postal/v1/downloads/.hidden")).status).toBe(404);
    expect((await get("/api/nothing/v1/downloads")).status).toBe(404);
  });
});
