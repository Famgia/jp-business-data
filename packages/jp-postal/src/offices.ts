import { parseCsvLine } from "./csv.ts";
import type { OfficeData, PostalOffice } from "./types.ts";

export const OFFICE_SOURCE =
  "Japan Post jigyosyo.zip, 事業所の個別郵便番号 (https://www.post.japanpost.jp/zipcode/dl/jigyosyo/index-zip.html)";
export const OFFICE_LICENCE =
  "Japan Post's statement that it claims no copyright on postal code data is published on the address-data pages; the office-data page has no explicit statement";

/**
 * Parses 事業所の個別郵便番号 (jigyosyo.csv, 13 columns, no header):
 * 1 地方公共団体コード, 2 名称カナ (half-width), 3 名称, 4 都道府県, 5 市区町村, 6 町域, 7 番地等,
 * 8 個別郵便番号, 9 旧郵便番号, 10 取扱局, 11 個別番号の種別 (0 大口事業所, 1 私書箱), 12 複数番号の有無, 13 修正コード.
 * The kana is made full-width (NFKC); everything else stays as written. The 旧郵便番号 (column 9) is not kept.
 */
export function parseJigyosyo(csv: string, version: string): OfficeData {
  const offices: PostalOffice[] = csv
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map((line, i) => {
      const row = parseCsvLine(line);
      if (row.length < 13) throw new Error(`office line ${i + 1}: expected 13 columns, got ${row.length}`);
      if (!/^\d{5}$/.test(row[0]!) || !/^\d{7}$/.test(row[7]!)) throw new Error(`office line ${i + 1}: bad code`);
      const street = row[6]!;
      return {
        zip: row[7]!,
        cityCode: row[0]!,
        prefecture: row[3]!,
        city: row[4]!,
        town: row[5]!,
        street,
        box: /（([^（）]*)）$/.exec(street)?.[1] ?? "",
        name: row[2]!,
        nameKana: row[1]!.normalize("NFKC"),
        type: row[10] === "1" ? "po_box" : "company",
        handlingOffice: row[9]!,
        multiple: Number(row[11]),
        change: Number(row[12]),
      };
    });
  return { version, source: OFFICE_SOURCE, licence: OFFICE_LICENCE, offices };
}
