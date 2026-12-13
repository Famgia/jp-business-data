import { describe, expect, it } from "vitest";
import { parseCsvLine } from "../src/csv.ts";
import { parseUtfKenAll, splitTown } from "../src/parse.ts";
import { CSV } from "./fixture.ts";

describe("parseCsvLine", () => {
  it("handles quotes, commas and doubled quotes", () => {
    expect(parseCsvLine(`a,"b,c","d""e",`)).toEqual(["a", "b,c", 'd"e', ""]);
  });
});

describe("splitTown", () => {
  it("empties the placeholder 町域", () => {
    expect(splitTown("以下に掲載がない場合", "イカニケイサイガナイバアイ", "札幌市中央区")).toEqual({ name: "", kana: "", note: "" });
    expect(splitTown("岡谷市の次に番地がくる場合", "オカヤシノツギニバンチガクルバアイ", "岡谷市")).toEqual({ name: "", kana: "", note: "" });
    expect(splitTown("当別町一円", "トウベツチョウイチエン", "石狩郡当別町")).toEqual({ name: "", kana: "", note: "" });
  });
  it("splits the bracket into a note", () => {
    expect(splitTown("大通西（１〜１９丁目）", "オオドオリニシ（１−１９チョウメ）", "札幌市中央区")).toEqual({
      name: "大通西",
      kana: "オオドオリニシ",
      note: "１〜１９丁目",
    });
    expect(splitTown("常盤（その他）", "トキワ（ソノタ）", "札幌市南区").note).toBe("その他");
  });
  it("keeps a plain name", () => {
    expect(splitTown("旭ケ丘", "アサヒガオカ", "札幌市中央区")).toEqual({ name: "旭ケ丘", kana: "アサヒガオカ", note: "" });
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
    expect(data.towns.find((t) => t.zip === "0600000")).toMatchObject({ name: "", note: "" });
    expect(data.towns.filter((t) => t.name === "大通西").map((t) => t.note)).toEqual(["１〜１９丁目", "２０〜２８丁目"]);
    expect(data.towns.find((t) => t.zip === "1000301")?.name).toBe("");
  });
  it("joins a bracket that continues on the next row", () => {
    const rows = data.towns.filter((t) => t.zip === "5300001");
    expect(rows).toEqual([{ zip: "5300001", cityCode: "27100", name: "梅田", kana: "ウメダ", note: "第１ビル、第２ビル" }]);
    expect(data.towns).toHaveLength(11);
  });
  it("rejects a broken row", () => {
    expect(() => parseUtfKenAll("1,2,3", "2026-11")).toThrow();
  });
});
