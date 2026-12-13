import { normalizeSearchText, normalizeZip, searchTerms } from "./normalize.ts";
import type { PostalCity, PostalData, PostalPrefecture, PostalRecord, PostalTown } from "./types.ts";

export type { PostalCity, PostalData, PostalPrefecture, PostalRecord, PostalTown } from "./types.ts";
export { normalizeSearchText, normalizeZip, searchTerms } from "./normalize.ts";
export { parseUtfKenAll, splitTown } from "./parse.ts";
export { fromFile, toFile, type PostalFile } from "./file.ts";

/** In-memory lookups over the postal data. Pure (no file access): `./node` loads the data file. */
export class PostalIndex {
  readonly version: string;
  private readonly prefecturesByCode = new Map<string, PostalPrefecture>();
  private readonly citiesByCode = new Map<string, PostalCity>();
  private readonly citiesByPrefecture = new Map<string, PostalCity[]>();
  private readonly townsByZip = new Map<string, PostalTown[]>();
  private readonly townsByCity = new Map<string, PostalTown[]>();
  private haystacks: { kanji: string; kana: string }[] | undefined;

  private readonly data: PostalData;

  constructor(data: PostalData) {
    this.data = data;
    this.version = data.version;
    for (const p of data.prefectures) this.prefecturesByCode.set(p.code, p);
    for (const c of data.cities) {
      this.citiesByCode.set(c.code, c);
      push(this.citiesByPrefecture, c.prefectureCode, c);
    }
    for (const t of data.towns) {
      push(this.townsByZip, t.zip, t);
      push(this.townsByCity, t.cityCode, t);
    }
  }

  prefectures(): readonly PostalPrefecture[] {
    return this.data.prefectures;
  }

  /** Cities of a prefecture ("13"). Empty if the code is unknown. */
  cities(prefectureCode: string): readonly PostalCity[] {
    return this.citiesByPrefecture.get(prefectureCode) ?? [];
  }

  /** Towns of a city ("13101"), in the order of the source file. Empty if the code is unknown. */
  towns(cityCode: string): readonly PostalTown[] {
    return this.townsByCity.get(cityCode) ?? [];
  }

  /** Everything a postal code covers; accepts "100-0001", "１００−０００１", "〒1000001". Empty if not found. */
  lookup(code: string): PostalRecord[] {
    const zip = normalizeZip(code);
    return (zip ? this.townsByZip.get(zip) ?? [] : []).map((t) => this.record(t));
  }

  /**
   * Search by kanji or kana (hiragana is read as katakana; full-width and half-width are the same).
   * The text is split at spaces; every word must be found in the address
   * (prefecture + city + town, either in kanji or in kana). A word of only digits is a zip prefix.
   */
  search(text: string, limit = 50): PostalRecord[] {
    const { zipPrefixes, words } = searchTerms(text);
    if (zipPrefixes.length === 0 && words.length === 0) return [];
    const haystacks = (this.haystacks ??= this.data.towns.map((t) => this.haystack(t)));
    const found: PostalRecord[] = [];
    for (let i = 0; i < this.data.towns.length && found.length < limit; i++) {
      const town = this.data.towns[i]!;
      const hay = haystacks[i]!;
      if (!zipPrefixes.every((z) => town.zip.startsWith(z))) continue;
      if (!words.every((w) => hay.kanji.includes(w) || hay.kana.includes(w))) continue;
      found.push(this.record(town));
    }
    return found;
  }

  /** The two strings a town is searched in. D1 stores the same two joined by a space. */
  haystack(town: PostalTown): { kanji: string; kana: string } {
    const city = this.citiesByCode.get(town.cityCode)!;
    const pref = this.prefecturesByCode.get(city.prefectureCode)!;
    return {
      kanji: normalizeSearchText(pref.name + city.name + town.name),
      kana: normalizeSearchText(pref.kana + city.kana + town.kana),
    };
  }

  private record(town: PostalTown): PostalRecord {
    const city = this.citiesByCode.get(town.cityCode)!;
    return {
      zip: town.zip,
      prefecture: this.prefecturesByCode.get(city.prefectureCode)!,
      city,
      town: town.name,
      townKana: town.kana,
      note: town.note,
    };
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
