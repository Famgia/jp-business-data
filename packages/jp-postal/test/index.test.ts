import { describe, expect, it } from "vitest";
import { fromFile, PostalIndex, normalizeSearchText, normalizeZip, parseUtfKenAll, toFile } from "../src/index.ts";
import { CSV } from "./fixture.ts";

const data = parseUtfKenAll(CSV, "2026-11");
const index = new PostalIndex(data);

describe("normalize", () => {
  it("normalises zip codes", () => {
    expect(normalizeZip("100-0001")).toBe("1000001");
    expect(normalizeZip("〒１００−０００１")).toBe("1000001");
    expect(normalizeZip("1000")).toBeUndefined();
  });
  it("turns hiragana into katakana and NFKC the rest", () => {
    expect(normalizeSearchText("さっぽろ　ＡＢＣ１")).toBe("サッポロ abc1");
    expect(normalizeSearchText("ﾁﾖﾀﾞ")).toBe("チヨダ");
  });
});

describe("PostalIndex", () => {
  it("looks a code up with its prefecture and city", () => {
    const [record] = index.lookup("100-0001");
    expect(record).toMatchObject({ zip: "1000001", town: "千代田", prefecture: { name: "東京都" }, city: { name: "千代田区" } });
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
  it("round-trips", () => {
    expect(fromFile(toFile(data))).toEqual(data);
  });
});
