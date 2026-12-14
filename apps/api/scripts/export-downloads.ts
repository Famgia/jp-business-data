/**
 * Writes the full-download files that go to R2:
 *
 *   node scripts/export-downloads.ts [outDir]        (default: apps/api/.generated/downloads)
 *
 * Layout: <outDir>/<dataset>/<dataset>-<version>.{json,csv}; for postal also postal-<version>.json.gz and
 * postal-offices-<version>.{csv,json.gz} (事業所の個別郵便番号).
 * Upload each file to the key <dataset>/<file> (see README).
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countries } from "@jp-business-data/countries";
import { currencies, minorUnits } from "@jp-business-data/currencies";
import { DEFAULT_DATA_FILE, DEFAULT_OFFICE_FILE, readOfficeData, readPostalData } from "@jp-business-data/jp-postal/node";
import { languages } from "@jp-business-data/languages";
import { prefectures } from "@jp-business-data/prefectures";
import type { ListApi } from "@jp-business-data/standard-list";

const out = process.argv[2] ?? new URL("../.generated/downloads", import.meta.url).pathname;

const cell = (value: string | number): string => `"${String(value).replaceAll('"', '""')}"`;
const csv = (rows: (string | number)[][]): string => rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";

function folder(dataset: string): string {
  const dir = join(out, dataset);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writeList(dataset: string, api: ListApi, extra?: { header: string; value: (code: string) => number }): void {
  const dir = folder(dataset);
  const name = `${dataset}-${api.version}`;
  const items = api.list().map((item) => (extra ? { ...item, [extra.header]: extra.value(item.code) } : item));
  const meta = { dataset, version: api.version, standard: api.standard, source: api.source, licence: api.licence };
  writeFileSync(join(dir, `${name}.json`), JSON.stringify({ ...meta, items }, null, 1));
  const header = ["code", "ja", "vi", "en", ...(extra ? [extra.header] : [])];
  const rows = api.list().map((i) => [i.code, i.label.ja, i.label.vi, i.label.en, ...(extra ? [extra.value(i.code)] : [])]);
  writeFileSync(join(dir, `${name}.csv`), csv([header, ...rows]));
}

writeList("countries", countries);
writeList("currencies", currencies, { header: "minor_units", value: minorUnits });
writeList("languages", languages);
writeList("prefectures", prefectures);

const postal = readPostalData();
const dir = folder("postal");
copyFileSync(DEFAULT_DATA_FILE, join(dir, `postal-${postal.version}.json.gz`));
const prefByCode = new Map(postal.prefectures.map((p) => [p.code, p]));
const cityByCode = new Map(postal.cities.map((c) => [c.code, c]));
const rows = postal.towns.map((t) => {
  const city = cityByCode.get(t.cityCode)!;
  const pref = prefByCode.get(city.prefectureCode)!;
  return [
    t.zip, pref.code, pref.name, pref.kana, city.code, city.name, city.kana,
    t.name, t.kana, t.kind, t.note, t.building, t.buildingKana, t.floor ?? "", t.island ? 1 : 0,
    t.flags.splitAcrossZips ? 1 : 0, t.flags.lotRestartsPerKoaza ? 1 : 0, t.flags.hasChome ? 1 : 0, t.flags.multipleTowns ? 1 : 0,
    t.update?.status ?? 0, t.update?.reason ?? 0, t.raw.kanji, t.raw.kana, t.conditions.length ? JSON.stringify(t.conditions) : "",
  ];
});
writeFileSync(
  join(dir, `postal-${postal.version}.csv`),
  csv([
    [
      "zip", "prefecture_code", "prefecture", "prefecture_kana", "city_code", "city", "city_kana",
      "town", "town_kana", "kind", "note", "building", "building_kana", "floor", "island",
      "split_across_zips", "lot_restarts_per_koaza", "has_chome", "multiple_towns",
      "update_status", "update_reason", "raw_town", "raw_town_kana", "conditions",
    ],
    ...rows,
  ]),
);

// 事業所の個別郵便番号
const offices = readOfficeData();
copyFileSync(DEFAULT_OFFICE_FILE, join(dir, `postal-offices-${offices.version}.json.gz`));
writeFileSync(
  join(dir, `postal-offices-${offices.version}.csv`),
  csv([
    ["zip", "city_code", "prefecture", "city", "town", "street", "box", "name", "name_kana", "type", "handling_office", "multiple", "change"],
    ...offices.offices.map((o) => [o.zip, o.cityCode, o.prefecture, o.city, o.town, o.street, o.box, o.name, o.nameKana, o.type, o.handlingOffice, o.multiple, o.change]),
  ]),
);
console.log(`downloads written to ${out}`);
