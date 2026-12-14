import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromFile, PostalIndex, toFile } from "../src/index.ts";
import { PARTIAL_ISLAND_TOWNS, WHOLE_ISLAND_MUNICIPALITIES } from "../src/islands.ts";
import { parseUtfKenAll } from "../src/parse.ts";
import type { PostalKind } from "../src/types.ts";

// The real file (never committed): UTF_KEN_ALL=/path/to/utf_ken_all.csv, or packages/jp-postal/raw/utf_ken_all.csv.
const path = process.env["UTF_KEN_ALL"] ?? new URL("../raw/utf_ken_all.csv", import.meta.url).pathname;
const KINDS: PostalKind[] = ["whole_city", "town", "building", "building_floor", "range", "area", "other"];

describe.skipIf(!existsSync(path))("the whole utf_ken_all.csv", () => {
  const csv = existsSync(path) ? readFileSync(path, "utf8") : "";
  const lines = csv.split(/\r?\n/).filter((line) => line.trim() !== "");
  const data = parseUtfKenAll(csv, "test");
  const count = (kind: PostalKind): number => data.towns.filter((t) => t.kind === kind).length;

  it("loses no row and keeps every zip and the original text", () => {
    expect(data.towns).toHaveLength(lines.length); // no row is a continuation in the current file
    const zips = (rows: string[]): string[] => [...rows].sort();
    expect(zips(data.towns.map((t) => t.zip))).toEqual(zips(lines.map((l) => l.split(",")[2]!.replaceAll('"', ""))));
    for (const town of data.towns) expect(town.raw.kanji).not.toBe("");
    const rawKanji = new Set(lines.map((l) => l.split(",")[8]!.replaceAll('"', "")));
    for (const town of data.towns) expect(rawKanji.has(town.raw.kanji)).toBe(true);
  });

  it("gives every row exactly one known kind and the fields that go with it", () => {
    for (const town of data.towns) {
      expect(KINDS).toContain(town.kind);
      if (town.kind === "whole_city") expect(town.name).toBe("");
      if (town.kind === "building" || town.kind === "building_floor") {
        expect(town.building).not.toBe("");
        expect(town.floor).not.toBeNull();
        expect(town.kind === "building").toBe(town.floor === "basement_unknown");
      } else {
        expect(town.building).toBe("");
        expect(town.floor).toBeNull();
      }
    }
    expect(KINDS.reduce((sum, kind) => sum + count(kind), 0)).toBe(data.towns.length);
  });

  it("counts the kinds that can be counted in the source text", () => {
    const column = lines.map((l) => l.split(",")[8]!.replaceAll('"', ""));
    expect(count("building_floor")).toBe(column.filter((t) => /（[０-９]+階）$/.test(t)).length);
    expect(count("building")).toBe(column.filter((t) => t.endsWith("（地階・階層不明）")).length);
    expect(data.towns.filter((t) => t.conditions.some((c) => c.type === "except_buildings"))).toHaveLength(
      column.filter((t) => t.endsWith("（次のビルを除く）")).length,
    );
    expect(count("whole_city")).toBeGreaterThanOrEqual(column.filter((t) => t === "以下に掲載がない場合").length);
  });

  it("splits every building at a known town: the town is a prefix of the raw text", () => {
    for (const t of data.towns.filter((t) => t.kind === "building" || t.kind === "building_floor")) {
      expect(t.name).not.toBe("");
      expect(t.raw.kanji.startsWith(t.name + t.building.split("（")[0])).toBe(true);
    }
  });

  it("keeps the rows that are not understood few", () => {
    const withText = data.towns.filter((t) => t.conditions.some((c) => c.type === "text"));
    expect(withText.length).toBeLessThan(200);
  }, 30_000);

  it("flags every island municipality and every listed island 町域", () => {
    const cityCodes = new Set(data.cities.map((c) => c.code));
    for (const [code, name] of WHOLE_ISLAND_MUNICIPALITIES) {
      expect(cityCodes.has(code), `${code} ${name}`).toBe(true);
      expect(data.cities.find((c) => c.code === code)!.name.endsWith(name), `${code} ${name}`).toBe(true);
    }
    for (const [code, names] of PARTIAL_ISLAND_TOWNS) {
      for (const name of names) {
        expect(data.towns.some((t) => t.cityCode === code && t.raw.kanji.startsWith(name) && t.island), `${code} ${name}`).toBe(true);
      }
    }
  });

  it("survives the data file form", () => {
    expect(fromFile(JSON.parse(JSON.stringify(toFile(data))))).toEqual(data);
  }, 60_000);

  it("looks every code up and returns all rows of a duplicated code", () => {
    const index = new PostalIndex(data);
    const byZip = new Map<string, number>();
    for (const t of data.towns) byZip.set(t.zip, (byZip.get(t.zip) ?? 0) + 1);
    for (const [zip, n] of [...byZip].filter(([, n]) => n > 1).slice(0, 200)) expect(index.lookup(zip)).toHaveLength(n);
    expect(index.lookup(data.towns[0]!.zip).length).toBeGreaterThan(0);
  });
});
