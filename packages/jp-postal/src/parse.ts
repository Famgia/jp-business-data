import { parseCsvLine } from "./csv.ts";
import type { PostalCity, PostalData, PostalPrefecture, PostalTown } from "./types.ts";

export const SOURCE = "Japan Post utf_ken_all.csv (https://www.post.japanpost.jp/zipcode/dl/utf-zip.html)";
export const LICENCE = "Japan Post claims no copyright on the postal code data and allows free distribution";

// Columns of utf_ken_all.csv (0-based).
const COL = { cityCode: 0, zip: 2, prefKana: 3, cityKana: 4, townKana: 5, pref: 6, city: 7, town: 8 } as const;

/**
 * Cleaning rules for 町域 (the output of `splitTown`), all decided on the kanji text:
 *   - 「以下に掲載がない場合」 (no listed town): the code is for the whole city -> empty town.
 *   - 「<市区町村>の次に番地がくる場合」 (a lot number follows): same -> empty town.
 *   - 「<市区町村>一円」 (the whole municipality): same -> empty town.
 *   - Brackets 「大通西（１〜１９丁目）」: town = 「大通西」, note = 「１〜１９丁目」. The kana bracket is dropped.
 *     A bracket 「（その他）」 gives note 「その他」.
 *   - A row whose 町域 has an opening 「（」 but no closing 「）」 is continued on the following row(s) with the
 *     same zip (Japan Post's old fixed-width files cut long names that way); those rows are joined first.
 *     The current utf_ken_all.csv has no such row, but older files did, so the rule stays.
 * Names are otherwise kept exactly as Japan Post writes them (full-width digits and all).
 */
export function splitTown(
  kanji: string,
  kana: string,
  cityName: string,
): { name: string; kana: string; note: string } {
  const base = kanji.endsWith("一円") ? kanji.slice(0, -2) : undefined;
  const wholeCity =
    kanji === "以下に掲載がない場合" ||
    kanji.endsWith("の次に番地がくる場合") ||
    (base !== undefined && base !== "" && cityName.endsWith(base));
  if (wholeCity) return { name: "", kana: "", note: "" };

  const open = kanji.indexOf("（");
  if (open < 0) return { name: kanji, kana, note: "" };
  const kanaOpen = kana.indexOf("（");
  return {
    name: kanji.slice(0, open),
    kana: kanaOpen < 0 ? kana : kana.slice(0, kanaOpen),
    note: kanji.slice(open + 1).replace(/）$/, ""),
  };
}

const unclosed = (text: string): boolean => text.includes("（") && !text.includes("）");

/** Parses the text of utf_ken_all.csv into the cleaned data. `version` is the Japan Post update month, "YYYY-MM". */
export function parseUtfKenAll(csv: string, version: string): PostalData {
  const rows = csv
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map(parseCsvLine);

  const prefectures = new Map<string, PostalPrefecture>();
  const cities = new Map<string, PostalCity>();
  const towns: PostalTown[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length < 9) throw new Error(`line ${i + 1}: expected at least 9 columns, got ${row.length}`);
    let kanjiTown = row[COL.town]!;
    let kanaTown = row[COL.townKana]!;
    // join the continuation rows of a bracket that is not closed
    while (unclosed(kanjiTown) && i + 1 < rows.length && rows[i + 1]![COL.zip] === row[COL.zip]) {
      i++;
      kanjiTown += rows[i]![COL.town]!;
      kanaTown += rows[i]![COL.townKana]!;
    }

    const cityCode = row[COL.cityCode]!;
    const prefectureCode = cityCode.slice(0, 2);
    if (!/^\d{5}$/.test(cityCode) || !/^\d{7}$/.test(row[COL.zip]!)) throw new Error(`line ${i + 1}: bad code`);
    if (!prefectures.has(prefectureCode))
      prefectures.set(prefectureCode, { code: prefectureCode, name: row[COL.pref]!, kana: row[COL.prefKana]! });
    if (!cities.has(cityCode))
      cities.set(cityCode, { code: cityCode, prefectureCode, name: row[COL.city]!, kana: row[COL.cityKana]! });

    const town = splitTown(kanjiTown, kanaTown, row[COL.city]!);
    towns.push({ zip: row[COL.zip]!, cityCode, name: town.name, kana: town.kana, note: town.note });
  }

  const byCode = <T extends { code: string }>(a: T, b: T): number => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  return {
    version,
    source: SOURCE,
    licence: LICENCE,
    prefectures: [...prefectures.values()].sort(byCode),
    cities: [...cities.values()].sort(byCode),
    towns,
  };
}
