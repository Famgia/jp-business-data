import { describe, expect, it } from "vitest";
import { fromFile, fromOfficeFile, PostalIndex, normalizeSearchText, normalizeZip, parseJigyosyo, parseUtfKenAll, toFile, toOfficeFile } from "../src/index.ts";
import { CSV } from "./fixture.ts";
import { OFFICE_SAMPLES, SAMPLES } from "./samples.ts";

const data = parseUtfKenAll(CSV, "2026-11");
const index = new PostalIndex(data);

describe("normalize", () => {
  it("normalises zip codes", () => {
    expect(normalizeZip("100-0001")).toBe("1000001");
    expect(normalizeZip("〒１００−０００１")).toBe("1000001");
    expect(normalizeZip("1000")).toBeUndefined();
  });
  it("turns hiragana into katakana and NFKC the rest", () => {
    expect(normalizeSearchText("さっぽろ　ＡＢＣ１")).toBe("サツポロ abc1"); // small kana are read as large
    expect(normalizeSearchText("ﾁﾖﾀﾞ")).toBe("チヨダ");
    expect(normalizeSearchText("ｺ-ﾎﾟﾚ-ｼﾖﾝ")).toBe("コーポレーシヨン"); // a hyphen after kana is ー
    expect(normalizeSearchText("100-00")).toBe("100-00");
  });
});

describe("PostalIndex", () => {
  it("looks a code up with its prefecture and city", () => {
    const [record] = index.lookup("100-0001");
    expect(record).toMatchObject({
      source: "address",
      zip: "1000001",
      kind: "town",
      town: "千代田",
      prefecture: { name: "東京都" },
      city: { name: "千代田区" },
    });
    expect(index.lookup("9999999")).toEqual([]);
    expect(index.lookup("abc")).toEqual([]);
  });
  it("returns every town of a code shared by several", () => {
    expect(index.lookup("0600042")).toHaveLength(1);
  });
  it("walks the hierarchy", () => {
    expect(index.prefectures().map((p) => p.name)).toEqual(["北海道", "岩手県", "東京都", "長野県", "大阪府"]);
    expect(index.cities("01").map((c) => c.code)).toEqual(["01101", "01106"]);
    expect(index.towns("01101").map((t) => t.zip)).toEqual(["0600000", "0640941", "0600042", "0640820"]);
    expect(index.cities("99")).toEqual([]);
  });
  it("searches kanji, kana and hiragana", () => {
    expect(index.search("大通西").map((r) => r.zip)).toEqual(["0600042", "0640820"]);
    expect(index.search("オオドオリ").map((r) => r.zip)).toEqual(["0600042", "0640820"]);
    expect(index.search("おおどおり").map((r) => r.zip)).toEqual(["0600042", "0640820"]);
    expect(index.search("札幌市中央区 旭ケ丘").map((r) => r.zip)).toEqual(["0640941"]);
    expect(index.search("東京都千代田区大手町").map((r) => r.zip)).toEqual(["1000004"]);
  });
  it("searches by zip prefix and limits results", () => {
    expect(index.search("100-00").map((r) => r.zip)).toEqual(["1000001", "1000004"]);
    expect(index.search("北海道", 2)).toHaveLength(2);
    expect(index.search("   ")).toEqual([]);
  });
});

describe("data file form", () => {
  it("round-trips, also through JSON", () => {
    expect(fromFile(toFile(data))).toEqual(data);
    const samples = parseUtfKenAll(SAMPLES, "2026-11");
    expect(fromFile(JSON.parse(JSON.stringify(toFile(samples))))).toEqual(samples);
    const offices = parseJigyosyo(OFFICE_SAMPLES, "2026-11");
    expect(fromOfficeFile(JSON.parse(JSON.stringify(toOfficeFile(offices))))).toEqual(offices);
  });
  it("refuses a file in the old format", () => {
    expect(() => fromFile({ version: "x", source: "", licence: "", prefectures: [], cities: [], towns: [] } as never)).toThrow(/old format/);
  });
});

describe("buildings and islands in lookups and search", () => {
  const full = new PostalIndex(parseUtfKenAll(SAMPLES, "2026-11"), parseJigyosyo(OFFICE_SAMPLES, "2026-11"));
  it("looks up one floor of a building", () => {
    expect(full.lookup("980-6101")).toMatchObject([
      { source: "address", kind: "building_floor", town: "中央", building: "アエル", floor: 1, prefecture: { name: "宮城県" }, city: { name: "仙台市青葉区" } },
    ]);
  });
  it("finds a building by name, in kanji, katakana and hiragana", () => {
    for (const q of ["アエル", "あえる", "中央アエル", "仙台 アエル"]) {
      expect(full.search(q).map((r) => r.zip)).toEqual(["9806190", "9806101", "9806102", "9806103"]);
    }
    expect(full.search("ミッドランド").map((r) => r.zip)).toEqual(["4506290", "4506201", "4506202"]);
  });
  it("flags islands in the records", () => {
    expect(full.lookup("1002101")).toMatchObject([{ town: "父島", island: true }]);
  });
});

describe("office codes (事業所の個別郵便番号)", () => {
  const offices = parseJigyosyo(OFFICE_SAMPLES, "2026-11");
  const full = new PostalIndex(parseUtfKenAll(SAMPLES, "2026-11"), offices);
  it("parses the columns", () => {
    expect(offices.offices).toHaveLength(8);
    expect(offices.offices[0]).toMatchObject({
      zip: "0608621",
      cityCode: "01101",
      prefecture: "北海道",
      city: "札幌市中央区",
      town: "北一条西",
      street: "６丁目１－２アーバンネット札幌ビル２Ｆ",
      box: "",
      name: "株式会社　日本経済新聞社　札幌支社",
      type: "company",
      handlingOffice: "札幌中央",
      multiple: 0,
      change: 0,
    });
    expect(offices.offices[0]!.nameKana).toContain("ニホンケイザイシンブンシヤ"); // half-width kana made full-width
  });
  it("reads a P.O. box, a code with several numbers and a changed row", () => {
    expect(offices.offices[2]).toMatchObject({ zip: "0608703", type: "po_box", box: "札幌中央郵便局私書箱第２９号" });
    expect(offices.offices.find((o) => o.zip === "0608688")?.multiple).toBe(3);
    expect(offices.offices.find((o) => o.zip === "9948585")?.change).toBe(1);
  });
  it("looks a code up with the office record shape", () => {
    expect(full.lookup("060-8703")).toEqual([
      {
        source: "office",
        zip: "0608703",
        prefecture: { code: "01", name: "北海道" },
        city: { code: "01101", name: "札幌市中央区" },
        town: "北一条西",
        street: "９丁目１－５（札幌中央郵便局私書箱第２９号）",
        box: "札幌中央郵便局私書箱第２９号",
        name: "ＮＨＫ札幌拠点放送局",
        nameKana: expect.stringContaining("エヌエイチケイ"),
        type: "po_box",
        handlingOffice: "札幌中央",
        multiple: 0,
        change: 0,
      },
    ]);
  });
  it("searches by company name in kanji and by kana, with small kana and hyphens folded", () => {
    expect(full.search("北洋銀行").map((r) => r.zip)).toEqual(["0608661"]);
    expect(full.search("ほくようぎんこう").map((r) => r.zip)).toEqual(["0608661"]);
    expect(full.search("ベネッセコーポレーション").map((r) => r.zip)).toEqual(["0608686", "0608688"]);
  });
  it("works without office data", () => {
    expect(new PostalIndex(parseUtfKenAll(SAMPLES, "2026-11")).lookup("0608703")).toEqual([]);
  });
});
