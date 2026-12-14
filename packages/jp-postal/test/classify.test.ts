import { describe, expect, it } from "vitest";
import { parseUtfKenAll } from "../src/parse.ts";
import { PostalIndex } from "../src/index.ts";
import type { PostalTown } from "../src/types.ts";
import { SAMPLES } from "./samples.ts";

const data = parseUtfKenAll(SAMPLES, "2026-11");

/** The one row with this zip (and this kanji text when a zip has several rows). */
function row(zip: string, kanji?: string): PostalTown {
  const found = data.towns.filter((t) => t.zip === zip && (kanji === undefined || t.raw.kanji === kanji));
  expect(found, `${zip} ${kanji ?? ""}`).toHaveLength(1);
  return found[0]!;
}

describe("whole_city", () => {
  it("covers 以下に掲載がない場合, 次に番地がくる場合 and 一円", () => {
    for (const [zip, kanji] of [
      ["0600000", "以下に掲載がない場合"],
      ["1002100", "以下に掲載がない場合"],
      ["8113213", "福津市の次に番地がくる場合"],
      ["1000301", "利島村一円"],
      ["4010320", "鳴沢村一円"],
    ] as const) {
      expect(row(zip, kanji)).toMatchObject({ kind: "whole_city", name: "", kana: "", note: "", building: "", floor: null, conditions: [] });
    }
  });
});

describe("town", () => {
  it("keeps a plain 町域 and reads the flag columns", () => {
    expect(row("0640941")).toMatchObject({
      kind: "town",
      name: "旭ケ丘",
      kana: "アサヒガオカ",
      flags: { splitAcrossZips: false, lotRestartsPerKoaza: false, hasChome: true, multipleTowns: false },
      update: null,
      island: false,
    });
    expect(row("4500002").flags).toMatchObject({ splitAcrossZips: true, hasChome: true });
  });
  it("reads the update columns 14 and 15", () => {
    expect(row("9902347").update).toEqual({ status: 1, reason: 5 });
    expect(row("2770808").update).toEqual({ status: 1, reason: 3 });
  });
  it("keeps a comma list that is not in a bracket as a name", () => {
    expect(row("4411324")).toMatchObject({ kind: "town", name: "井道、奥井道、内井道" });
  });
});

describe("buildings", () => {
  it("gives every floor of 中央アエル its own row and the basement row the building", () => {
    const rows = data.towns.filter((t) => t.cityCode === "04101" && t.building === "アエル");
    expect(rows.map((t) => [t.zip, t.kind, t.floor])).toEqual([
      ["9806190", "building", "basement_unknown"],
      ["9806101", "building_floor", 1],
      ["9806102", "building_floor", 2],
      ["9806103", "building_floor", 3],
    ]);
    expect(rows[1]).toMatchObject({ name: "中央", kana: "チュウオウ", buildingKana: "アエル", note: "１階", raw: { kanji: "中央アエル（１階）" } });
    expect(rows[0]).toMatchObject({ note: "地階・階層不明", raw: { kanji: "中央アエル（地階・階層不明）" } });
  });
  it("keeps 高層棟 in the building name, with the kana of it", () => {
    expect(row("4506201")).toMatchObject({
      kind: "building_floor",
      name: "名駅",
      kana: "メイエキ",
      building: "ミッドランドスクエア（高層棟）",
      buildingKana: "ミッドランドスクエア（コウソウトウ）",
      floor: 1,
      note: "高層棟／１階",
    });
    expect(row("4506290")).toMatchObject({ kind: "building", floor: "basement_unknown" });
  });
  it("finds the town from the other 町域 of the city when there is no 次のビルを除く row", () => {
    expect(row("1057501")).toMatchObject({
      name: "海岸",
      building: "東京ポートシティ竹芝オフィスタワー",
      buildingKana: "トウキョウポートシティタケシバオフィスタワー",
      floor: 1,
    });
  });
  it("splits 大手町ＪＡビル at the town named by 大手町（次のビルを除く）", () => {
    expect(row("1006890")).toMatchObject({ kind: "building", name: "大手町", building: "ＪＡビル" });
    expect(row("1006802")).toMatchObject({ kind: "building_floor", name: "大手町", building: "ＪＡビル", floor: 2 });
  });
  it("groups the floors of a building for the API", () => {
    const [building, ...rest] = new PostalIndex(data).buildings("04101");
    expect(rest).toEqual([]);
    expect(building).toEqual({
      cityCode: "04101",
      town: "中央",
      townKana: "チュウオウ",
      building: "アエル",
      buildingKana: "アエル",
      floors: [
        { floor: "basement_unknown", zip: "9806190" },
        { floor: 1, zip: "9806101" },
        { floor: 2, zip: "9806102" },
        { floor: 3, zip: "9806103" },
      ],
    });
    expect(new PostalIndex(data).buildings("23105").map((b) => b.building)).toEqual(["ミッドランドスクエア（高層棟）"]);
  });
  it("does not make a floor row of the 次のビルを除く town", () => {
    expect(row("1000004")).toMatchObject({
      kind: "other",
      name: "大手町",
      note: "次のビルを除く",
      conditions: [{ type: "except_buildings" }],
      building: "",
      floor: null,
    });
    expect(row("9800021").conditions).toEqual([{ type: "except_buildings" }]);
  });
});

describe("range", () => {
  it("reads 丁目", () => {
    expect(row("0600042")).toMatchObject({ kind: "range", name: "大通西", note: "１〜１９丁目", conditions: [{ type: "chome", from: 1, to: 19 }] });
    expect(row("1050022").conditions).toEqual([
      { type: "chome", from: 1, to: 1 },
      { type: "chome", from: 2, to: 2 },
    ]);
  });
  it("reads lots with hyphens", () => {
    const lots = row("4530002");
    expect(lots.kind).toBe("range");
    expect(lots.conditions).toHaveLength(6);
    expect(lots.conditions[0]).toEqual({ type: "lot", from: "1-1-8" });
    expect(lots.conditions[1]).toEqual({ type: "lot", from: "1-1-12" });
  });
  it("reads 地割, also without a bracket", () => {
    expect(row("0282402")).toMatchObject({ kind: "range", name: "川井", conditions: [{ type: "jiwari", from: 9, to: 11 }] });
    expect(row("0295522")).toMatchObject({
      kind: "range",
      name: "野々宿",
      kana: "ノノシュク",
      conditions: [{ type: "jiwari", from: 60, to: 62, area: "野々宿" }],
    });
    expect(row("0295523")).toMatchObject({
      kind: "range",
      name: "柳沢",
      conditions: [
        { type: "jiwari", from: 70, to: 70, area: "柳沢" },
        { type: "jiwari", from: 71, to: 71, area: "柳沢" },
      ],
    });
  });
  it("keeps a part it does not understand next to the parts it does", () => {
    const row1 = row("9390321");
    expect(row1.kind).toBe("range");
    expect(row1.conditions).toEqual([
      { type: "text", value: "青井谷１" },
      { type: "chome", from: 2, to: 2 },
    ]);
    expect(row("6060068").kind).toBe("range");
    expect(row("6060068").conditions.some((c) => c.type === "text")).toBe(true);
  });
});

describe("exclusions", () => {
  it("keeps 「…を除く」 of a part as except", () => {
    expect(row("9800065")).toMatchObject({
      kind: "range",
      note: "１丁目「１１を除く」",
      conditions: [{ type: "chome", from: 1, to: 1, except: [{ type: "lot", from: "11" }] }],
    });
    const lots = row("4280049").conditions[0]!;
    expect(lots).toMatchObject({ type: "lot", from: "250", to: "343" });
    expect(lots.except).toHaveLength(8);
    expect(lots.except![6]).toEqual({ type: "lot", from: "294", to: "300" });
    expect(lots.except![7]).toEqual({ type: "lot", from: "302", to: "304" });
  });
  it("reads 4番地以上 with an exclusion and the names after it", () => {
    const conditions = row("9960301").conditions;
    expect(conditions).toHaveLength(10);
    expect(conditions[0]).toEqual({
      type: "lot",
      from: "430",
      open: true,
      except: [{ type: "lot", from: "1770-1", to: "2" }, { type: "lot", from: "1862-42" }, { type: "lot", from: "1923-5" }],
    });
    expect(conditions[1]).toMatchObject({ type: "name", value: "大谷地" });
  });
  it("reads a bracket that only says 「…を除く」 as an exclusion of the whole 町域", () => {
    expect(row("4400075", "花田町官有地（無番地を除く）")).toMatchObject({
      kind: "other",
      name: "花田町官有地",
      conditions: [{ type: "whole", except: [{ type: "name", value: "無番地" }] }],
    });
    expect(row("4400075", "花田町西宿（１１０−２、１１０−７、１１０−１０番地を除く）").conditions).toEqual([
      { type: "whole", except: [{ type: "lot", from: "110-2" }, { type: "lot", from: "110-7" }, { type: "lot", from: "110-10" }] },
    ]);
    expect(row("7201264").conditions).toEqual([{ type: "whole", except: [{ type: "lot", from: "376-10" }] }]);
    expect(row("7983321").conditions).toEqual([{ type: "whole", except: [{ type: "name", value: "乙" }] }]);
  });
  it("keeps 「…」以外 and 丁目 followed by numbers as text", () => {
    for (const zip of ["0482402", "0482331", "0613484"]) {
      expect(row(zip)).toMatchObject({ kind: "other", conditions: [{ type: "text" }] });
    }
    expect(row("0482402").conditions[0]).toEqual({
      type: "text",
      value: "１丁目、２丁目「６５１、６６２、６６８番地」以外、３丁目５、１３−４、２０、６７８、６８７番地",
    });
  });
});

describe("area and other", () => {
  it("lists names with their kana and the 除く of a name", () => {
    const row1 = row("0330071");
    expect(row1.kind).toBe("area");
    expect(row1.conditions).toHaveLength(22);
    expect(row1.conditions[0]).toEqual({ type: "name", value: "内金矢", kana: "ウチカナヤ" });
    expect(row1.conditions[10]).toEqual({ type: "name", value: "下久保", kana: "シモクボ", except: [{ type: "lot", from: "174" }] });
    expect(row1.conditions[14]!.except).toHaveLength(5);
  });
  it("reads 「…」 after a name as its detail, with kana", () => {
    expect(row("3703321").conditions[0]).toEqual({ type: "name", value: "烏帽子", detail: "榛名湖畔", kana: "エボシ", detailKana: "ハルナコハン" });
    expect(row("3703321")).toMatchObject({ kind: "other", conditions: [expect.anything(), { type: "text", value: "烏帽子国有林７７林班" }] });
    expect(row("2820010")).toMatchObject({ kind: "area", conditions: [{ type: "name", value: "成田国際空港内", kana: "ナリタコクサイクウコウナイ" }] });
  });
  it("reads その他, alone and in a list", () => {
    expect(row("0050863")).toMatchObject({ kind: "other", note: "その他", conditions: [{ type: "rest" }] });
    expect(row("4500002")).toMatchObject({ kind: "other", conditions: [{ type: "rest" }] });
    expect(row("0392371")).toMatchObject({ kind: "other", conditions: [{ type: "rest" }] });
    const both = row("4400845", "高師町（北原、その他）");
    expect(both.kind).toBe("area");
    expect(both.conditions).toMatchObject([{ type: "name", value: "北原" }, { type: "rest" }]);
  });
  it("keeps what is not understood as text and still gives it a kind", () => {
    expect(row("0802333")).toMatchObject({ kind: "other", conditions: [{ type: "text", value: "西５〜８線７９〜１１０番地" }] });
    expect(row("0770013")).toMatchObject({ kind: "other", conditions: [{ type: "text", value: "１〜１２線" }] });
    expect(row("0285102").kind).toBe("other"); // 葛巻（第４０地割「…を除く」〜第４５地割）
    expect(row("0285102").conditions).toEqual([{ type: "text", value: "第４０地割「５７番地１２５、１７６を除く」〜第４５地割" }]);
    expect(row("3842304").kind).toBe("other"); // 茂田井
  });
});

describe("duplicated codes", () => {
  it("keeps every row of a code and lookup returns them all", () => {
    expect(data.towns.filter((t) => t.zip === "4400075")).toHaveLength(2);
    const records = new PostalIndex(data).lookup("440-0075");
    expect(records.map((r) => (r.source === "address" ? r.raw.kanji : ""))).toEqual([
      "花田町官有地（無番地を除く）",
      "花田町西宿（１１０−２、１１０−７、１１０−１０番地を除く）",
    ]);
  });
});

describe("islands", () => {
  it("flags the whole municipality of an island municipality, including its whole_city row", () => {
    for (const zip of ["1002100", "1002101", "1002211", "1000301", "9070000"]) expect(row(zip).island).toBe(true);
  });
  it("flags the island 町域 of a municipality that is only partly islands", () => {
    expect(row("9980281")).toMatchObject({ name: "飛島", island: true });
  });
  it("does not flag the mainland", () => {
    for (const zip of ["0640941", "1000004", "4010320", "9806101"]) expect(row(zip).island).toBe(false);
  });
});
