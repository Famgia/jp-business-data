import type {
  OfficeData,
  PostalCity,
  PostalCondition,
  PostalData,
  PostalFloor,
  PostalKind,
  PostalOffice,
  PostalPrefecture,
  PostalTown,
} from "./types.ts";

/**
 * The on-disk form: the same data with rows as arrays, so the JSON stays small before gzip.
 * (`prefectureCode` of a city is the first two digits of its code, so it is not stored. A `raw` text that
 * equals `name` / `kana` is stored as "". The four flags are bits 1, 2, 4, 8; `update` is status * 10 + reason.)
 */
export interface PostalFile {
  format: 2;
  version: string;
  source: string;
  licence: string;
  prefectures: [code: string, name: string, kana: string][];
  cities: [code: string, name: string, kana: string][];
  towns: [
    zip: string,
    cityCode: string,
    kind: PostalKind,
    name: string,
    kana: string,
    note: string,
    rawKanji: string,
    rawKana: string,
    building: string,
    buildingKana: string,
    floor: PostalFloor | null,
    conditions: PostalCondition[],
    flags: number,
    update: number,
    island: 0 | 1,
  ][];
}

export function toFile(data: PostalData): PostalFile {
  return {
    format: 2,
    version: data.version,
    source: data.source,
    licence: data.licence,
    prefectures: data.prefectures.map((p) => [p.code, p.name, p.kana]),
    cities: data.cities.map((c) => [c.code, c.name, c.kana]),
    towns: data.towns.map((t) => [
      t.zip,
      t.cityCode,
      t.kind,
      t.name,
      t.kana,
      t.note,
      t.raw.kanji === t.name ? "" : t.raw.kanji,
      t.raw.kana === t.kana ? "" : t.raw.kana,
      t.building,
      t.buildingKana,
      t.floor,
      t.conditions,
      (t.flags.splitAcrossZips ? 1 : 0) |
        (t.flags.lotRestartsPerKoaza ? 2 : 0) |
        (t.flags.hasChome ? 4 : 0) |
        (t.flags.multipleTowns ? 8 : 0),
      t.update ? t.update.status * 10 + t.update.reason : 0,
      t.island ? 1 : 0,
    ]),
  };
}

export function fromFile(file: PostalFile): PostalData {
  if (file.format !== 2) throw new Error("the postal data file is in an old format: run `npm run build:postal` again");
  return {
    version: file.version,
    source: file.source,
    licence: file.licence,
    prefectures: file.prefectures.map(([code, name, kana]): PostalPrefecture => ({ code, name, kana })),
    cities: file.cities.map(([code, name, kana]): PostalCity => ({ code, prefectureCode: code.slice(0, 2), name, kana })),
    towns: file.towns.map(
      ([zip, cityCode, kind, name, kana, note, rawKanji, rawKana, building, buildingKana, floor, conditions, flags, update, island]): PostalTown => ({
        zip,
        cityCode,
        kind,
        name,
        kana,
        note,
        raw: { kanji: rawKanji === "" ? name : rawKanji, kana: rawKana === "" ? kana : rawKana },
        building,
        buildingKana,
        floor,
        conditions,
        flags: {
          splitAcrossZips: (flags & 1) !== 0,
          lotRestartsPerKoaza: (flags & 2) !== 0,
          hasChome: (flags & 4) !== 0,
          multipleTowns: (flags & 8) !== 0,
        },
        update: update === 0 ? null : { status: Math.floor(update / 10), reason: update % 10 },
        island: island === 1,
      }),
    ),
  };
}

/** The on-disk form of the office data (事業所の個別郵便番号). */
export interface OfficeFile {
  format: 1;
  version: string;
  source: string;
  licence: string;
  offices: [
    zip: string,
    cityCode: string,
    prefecture: string,
    city: string,
    town: string,
    street: string,
    box: string,
    name: string,
    nameKana: string,
    type: 0 | 1,
    handlingOffice: string,
    multiple: number,
    change: number,
  ][];
}

export function toOfficeFile(data: OfficeData): OfficeFile {
  return {
    format: 1,
    version: data.version,
    source: data.source,
    licence: data.licence,
    offices: data.offices.map((o) => [
      o.zip,
      o.cityCode,
      o.prefecture,
      o.city,
      o.town,
      o.street,
      o.box,
      o.name,
      o.nameKana,
      o.type === "po_box" ? 1 : 0,
      o.handlingOffice,
      o.multiple,
      o.change,
    ]),
  };
}

export function fromOfficeFile(file: OfficeFile): OfficeData {
  if (file.format !== 1) throw new Error("the office data file is in an unknown format: run `npm run build:postal` again");
  return {
    version: file.version,
    source: file.source,
    licence: file.licence,
    offices: file.offices.map(
      ([zip, cityCode, prefecture, city, town, street, box, name, nameKana, type, handlingOffice, multiple, change]): PostalOffice => ({
        zip,
        cityCode,
        prefecture,
        city,
        town,
        street,
        box,
        name,
        nameKana,
        type: type === 1 ? "po_box" : "company",
        handlingOffice,
        multiple,
        change,
      }),
    ),
  };
}
