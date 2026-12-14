import { describe, expect, it } from "vitest";
import { parseCsvLine } from "../src/csv.ts";
import { classifyTown, parseConditions, parseUtfKenAll, splitBrackets, splitTop } from "../src/parse.ts";
import { CSV } from "./fixture.ts";

describe("parseCsvLine", () => {
  it("handles quotes, commas and doubled quotes", () => {
    expect(parseCsvLine(`a,"b,c","d""e",`)).toEqual(["a", "b,c", 'd"e', ""]);
  });
});

describe("splitBrackets / splitTop", () => {
  it("splits a head and its brackets", () => {
    expect(splitBrackets("旭ケ丘")).toEqual({ head: "旭ケ丘", groups: [] });
    expect(splitBrackets("大通西（１〜１９丁目）")).toEqual({ head: "大通西", groups: ["１〜１９丁目"] });
    expect(splitBrackets("名駅ミッドランドスクエア（高層棟）（１階）")).toEqual({
      head: "名駅ミッドランドスクエア",
      groups: ["高層棟", "１階"],
    });
  });
  it("rejects a bracket that is not closed or has text after it", () => {
    expect(splitBrackets("梅田（第１ビル、")).toBeUndefined();
    expect(splitBrackets("梅田（第１ビル）の北")).toBeUndefined();
  });
  it("does not split inside 「」 or ＜＞", () => {
    expect(splitTop("a、b「c、d」、e")).toEqual(["a", "b「c、d」", "e"]);
    expect(splitTop("ア＜１、２ヲノゾク＞、イ")).toEqual(["ア＜１、２ヲノゾク＞", "イ"]);
  });
});

describe("classifyTown", () => {
  it("gives the whole-city rows an empty name", () => {
    expect(classifyTown("以下に掲載がない場合", "イカニケイサイガナイバアイ", "札幌市中央区")).toMatchObject({ kind: "whole_city", name: "", kana: "", note: "" });
    expect(classifyTown("岡谷市の次に番地がくる場合", "オカヤシノツギニバンチガクルバアイ", "岡谷市").kind).toBe("whole_city");
    expect(classifyTown("当別町一円", "トウベツチョウイチエン", "石狩郡当別町").kind).toBe("whole_city");
  });
  it("keeps 一円 that is not the municipality as a town", () => {
    expect(classifyTown("山田一円", "ヤマダイチエン", "札幌市中央区")).toMatchObject({ kind: "town", name: "山田一円" });
  });
  it("splits the bracket into note and conditions", () => {
    expect(classifyTown("大通西（１〜１９丁目）", "オオドオリニシ（１−１９チョウメ）", "札幌市中央区")).toEqual({
      kind: "range",
      name: "大通西",
      kana: "オオドオリニシ",
      note: "１〜１９丁目",
      building: "",
      buildingKana: "",
      floor: null,
      conditions: [{ type: "chome", from: 1, to: 19 }],
    });
  });
  it("keeps a plain name", () => {
    expect(classifyTown("旭ケ丘", "アサヒガオカ", "札幌市中央区")).toMatchObject({ kind: "town", name: "旭ケ丘", kana: "アサヒガオカ", note: "" });
  });
  it("splits a building with the town it is given", () => {
    const found = { kanji: "中央", kana: "チュウオウ", strong: true };
    expect(classifyTown("中央アエル（１階）", "チュウオウアエル（１カイ）", "仙台市青葉区", () => found)).toMatchObject({
      kind: "building_floor",
      name: "中央",
      kana: "チュウオウ",
      building: "アエル",
      buildingKana: "アエル",
      floor: 1,
      note: "１階",
    });
    // without a known town the whole text is the building name
    expect(classifyTown("中央アエル（地階・階層不明）", "チュウオウアエル（チカイ・カイソウフメイ）", "仙台市青葉区")).toMatchObject({
      kind: "building",
      name: "",
      building: "中央アエル",
      floor: "basement_unknown",
    });
  });
});

describe("parseConditions", () => {
  it("reads 丁目 numbers and lets 「１、２丁目」 share the unit", () => {
    expect(parseConditions("１、２丁目")).toEqual([
      { type: "chome", from: 1, to: 1 },
      { type: "chome", from: 2, to: 2 },
    ]);
    expect(parseConditions("１〜１９丁目")).toEqual([{ type: "chome", from: 1, to: 19 }]);
  });
  it("reads lots, lot ranges and 以上", () => {
    expect(parseConditions("１−１−８、３〜５、７番地")).toEqual([
      { type: "lot", from: "1-1-8" },
      { type: "lot", from: "3", to: "5" },
      { type: "lot", from: "7" },
    ]);
    expect(parseConditions("４３０番地以上")).toEqual([{ type: "lot", from: "430", open: true }]);
  });
  it("reads 地割", () => {
    expect(parseConditions("第９地割〜第１１地割")).toEqual([{ type: "jiwari", from: 9, to: 11 }]);
  });
  it("reads exclusions of a part and of the whole list", () => {
    expect(parseConditions("１丁目「１１を除く」")).toEqual([{ type: "chome", from: 1, to: 1, except: [{ type: "lot", from: "11" }] }]);
    expect(parseConditions("２丁目「６５１、６６２番地」以外")).toEqual([
      { type: "chome", from: 2, to: 2, except: [{ type: "lot", from: "651" }, { type: "lot", from: "662" }] },
    ]);
    expect(parseConditions("１１０−２、１１０−７番地を除く")).toEqual([
      { type: "whole", except: [{ type: "lot", from: "110-2" }, { type: "lot", from: "110-7" }] },
    ]);
  });
  it("keeps what it does not understand as text", () => {
    expect(parseConditions("西５〜８線７９〜１１０番地")).toEqual([{ type: "text", value: "西５〜８線７９〜１１０番地" }]);
    expect(parseConditions("５丁目１番地")).toEqual([{ type: "text", value: "５丁目１番地" }]);
  });
});

describe("parseUtfKenAll", () => {
  const data = parseUtfKenAll(CSV, "2026-11");
  it("builds prefectures and cities from the rows", () => {
    expect(data.version).toBe("2026-11");
    expect(data.prefectures.map((p) => p.code)).toEqual(["01", "03", "13", "20", "27"]);
    expect(data.prefectures[0]).toEqual({ code: "01", name: "北海道", kana: "ホッカイドウ" });
    expect(data.cities.find((c) => c.code === "13362")).toMatchObject({ prefectureCode: "13", name: "利島村" });
  });
  it("keeps one row per source row and cleans 町域", () => {
    expect(data.towns.find((t) => t.zip === "0600000")).toMatchObject({ kind: "whole_city", name: "", note: "" });
    expect(data.towns.filter((t) => t.name === "大通西").map((t) => t.note)).toEqual(["１〜１９丁目", "２０〜２８丁目"]);
    expect(data.towns.find((t) => t.zip === "1000301")).toMatchObject({ kind: "whole_city", name: "", raw: { kanji: "利島村一円" } });
    expect(data.towns.find((t) => t.zip === "1000004")).toMatchObject({ kind: "other", name: "大手町", conditions: [{ type: "except_buildings" }] });
  });
  it("joins a bracket that continues on the next row", () => {
    const rows = data.towns.filter((t) => t.zip === "5300001");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "梅田",
      kana: "ウメダ",
      note: "第１ビル、第２ビル",
      raw: { kanji: "梅田（第１ビル、第２ビル）", kana: "ウメダ（ダイ１ビル、ダイ２ビル）" },
    });
    expect(data.towns).toHaveLength(11);
  });
  it("rejects a broken row", () => {
    expect(() => parseUtfKenAll("1,2,3", "2026-11")).toThrow();
  });
});
