import type { PostalCity, PostalData, PostalPrefecture, PostalTown } from "./types.ts";

/**
 * The on-disk form: the same data with rows as arrays, so the JSON stays small before gzip.
 * (`prefectureCode` of a city is the first two digits of its code, so it is not stored.)
 */
export interface PostalFile {
  version: string;
  source: string;
  licence: string;
  prefectures: [code: string, name: string, kana: string][];
  cities: [code: string, name: string, kana: string][];
  towns: [zip: string, cityCode: string, name: string, kana: string, note: string][];
}

export function toFile(data: PostalData): PostalFile {
  return {
    version: data.version,
    source: data.source,
    licence: data.licence,
    prefectures: data.prefectures.map((p) => [p.code, p.name, p.kana]),
    cities: data.cities.map((c) => [c.code, c.name, c.kana]),
    towns: data.towns.map((t) => [t.zip, t.cityCode, t.name, t.kana, t.note]),
  };
}

export function fromFile(file: PostalFile): PostalData {
  return {
    version: file.version,
    source: file.source,
    licence: file.licence,
    prefectures: file.prefectures.map(([code, name, kana]): PostalPrefecture => ({ code, name, kana })),
    cities: file.cities.map(([code, name, kana]): PostalCity => ({ code, prefectureCode: code.slice(0, 2), name, kana })),
    towns: file.towns.map(([zip, cityCode, name, kana, note]): PostalTown => ({ zip, cityCode, name, kana, note })),
  };
}
