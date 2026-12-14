import { normalizeSearchText, normalizeZip, searchTerms } from "./normalize.ts";
import type {
  OfficeData,
  PostalBuilding,
  PostalCity,
  PostalData,
  PostalFloor,
  PostalOffice,
  PostalOfficeRecord,
  PostalPrefecture,
  PostalRecord,
  PostalTown,
} from "./types.ts";

export type * from "./types.ts";
export { normalizeSearchText, normalizeZip, searchTerms } from "./normalize.ts";
export { classifyTown, parseConditions, parseUtfKenAll, splitBrackets, splitTop } from "./parse.ts";
export { parseJigyosyo } from "./offices.ts";
export { isIsland, PARTIAL_ISLAND_TOWNS, WHOLE_ISLAND_MUNICIPALITIES } from "./islands.ts";
export {
  flagsFromBits,
  flagsToBits,
  fromFile,
  fromOfficeFile,
  toFile,
  toOfficeFile,
  updateFromCode,
  updateToCode,
  type OfficeFile,
  type PostalFile,
} from "./file.ts";

/** In-memory lookups over the postal data. Pure (no file access): `./node` loads the data files. */
export class PostalIndex {
  readonly version: string;
  private readonly prefecturesByCode = new Map<string, PostalPrefecture>();
  private readonly citiesByCode = new Map<string, PostalCity>();
  private readonly citiesByPrefecture = new Map<string, PostalCity[]>();
  private readonly townsByZip = new Map<string, PostalTown[]>();
  private readonly townsByCity = new Map<string, PostalTown[]>();
  private readonly officesByZip = new Map<string, PostalOffice[]>();
  private haystacks: { kanji: string; kana: string }[] | undefined;
  private officeHaystacks: { kanji: string; kana: string }[] | undefined;

  private readonly data: PostalData;
  private readonly officeData: OfficeData | undefined;

  constructor(data: PostalData, offices?: OfficeData) {
    this.data = data;
    this.officeData = offices;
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
    for (const o of offices?.offices ?? []) push(this.officesByZip, o.zip, o);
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

  /** The buildings of a city that have a code per floor, each with all its floors. */
  buildings(cityCode: string): PostalBuilding[] {
    return groupBuildings(this.towns(cityCode));
  }

  /**
   * Everything a postal code covers: address records first, then office records (事業所の個別郵便番号).
   * Accepts "100-0001", "１００−０００１", "〒1000001". Empty if not found.
   */
  lookup(code: string): (PostalRecord | PostalOfficeRecord)[] {
    const zip = normalizeZip(code);
    if (!zip) return [];
    return [
      ...(this.townsByZip.get(zip) ?? []).map((t) => this.record(t)),
      ...(this.officesByZip.get(zip) ?? []).map((o) => this.officeRecord(o)),
    ];
  }

  /**
   * Search by kanji or kana (hiragana is read as katakana; full-width and half-width are the same; small kana
   * are read as large). The text is split at spaces; every word must be found in the address
   * (prefecture + city + town + building, either in kanji or in kana), or for an office in its address or name.
   * A word of only digits is a zip prefix. Address records come before office records.
   */
  search(text: string, limit = 50): (PostalRecord | PostalOfficeRecord)[] {
    const { zipPrefixes, words } = searchTerms(text);
    if (zipPrefixes.length === 0 && words.length === 0) return [];
    const matches = (zip: string, hay: { kanji: string; kana: string }): boolean =>
      zipPrefixes.every((z) => zip.startsWith(z)) && words.every((w) => hay.kanji.includes(w) || hay.kana.includes(w));
    const found: (PostalRecord | PostalOfficeRecord)[] = [];
    const haystacks = (this.haystacks ??= this.data.towns.map((t) => this.haystack(t)));
    for (let i = 0; i < this.data.towns.length && found.length < limit; i++) {
      const town = this.data.towns[i]!;
      if (matches(town.zip, haystacks[i]!)) found.push(this.record(town));
    }
    const offices = this.officeData?.offices ?? [];
    const officeHaystacks = (this.officeHaystacks ??= offices.map((o) => officeHaystack(o)));
    for (let i = 0; i < offices.length && found.length < limit; i++) {
      const office = offices[i]!;
      if (matches(office.zip, officeHaystacks[i]!)) found.push(this.officeRecord(office));
    }
    return found;
  }

  /** The two strings a town is searched in. D1 stores the same two joined by a space. */
  haystack(town: PostalTown): { kanji: string; kana: string } {
    const city = this.citiesByCode.get(town.cityCode)!;
    const pref = this.prefecturesByCode.get(city.prefectureCode)!;
    return {
      kanji: normalizeSearchText(pref.name + city.name + town.name + town.building),
      kana: normalizeSearchText(pref.kana + city.kana + town.kana + town.buildingKana),
    };
  }

  private record(town: PostalTown): PostalRecord {
    const city = this.citiesByCode.get(town.cityCode)!;
    const { cityCode: _cityCode, name, kana, ...rest } = town;
    return {
      source: "address",
      ...rest,
      prefecture: this.prefecturesByCode.get(city.prefectureCode)!,
      city,
      town: name,
      townKana: kana,
    };
  }

  private officeRecord(office: PostalOffice): PostalOfficeRecord {
    return officeRecord(office);
  }
}

/** The two strings an office is searched in (kanji: address and name; kana: the name). D1 stores the same two. */
export function officeHaystack(office: PostalOffice): { kanji: string; kana: string } {
  return {
    kanji: normalizeSearchText(office.prefecture + office.city + office.town + office.street + office.name),
    kana: normalizeSearchText(office.nameKana),
  };
}

export function officeRecord(office: PostalOffice): PostalOfficeRecord {
  return {
    source: "office",
    zip: office.zip,
    prefecture: { code: office.cityCode.slice(0, 2), name: office.prefecture },
    city: { code: office.cityCode, name: office.city },
    town: office.town,
    street: office.street,
    box: office.box,
    name: office.name,
    nameKana: office.nameKana,
    type: office.type,
    handlingOffice: office.handlingOffice,
    multiple: office.multiple,
    change: office.change,
  };
}

/** Groups the floor rows of a list of towns (one city) into buildings, in the order they first appear. */
export function groupBuildings(
  towns: readonly Pick<PostalTown, "zip" | "cityCode" | "kind" | "name" | "kana" | "building" | "buildingKana" | "floor">[],
): PostalBuilding[] {
  const buildings = new Map<string, PostalBuilding>();
  for (const t of towns) {
    if ((t.kind !== "building" && t.kind !== "building_floor") || t.floor === null) continue;
    const key = `${t.name}\u0000${t.building}`;
    let building = buildings.get(key);
    if (!building) {
      building = { cityCode: t.cityCode, town: t.name, townKana: t.kana, building: t.building, buildingKana: t.buildingKana, floors: [] };
      buildings.set(key, building);
    }
    building.floors.push({ floor: t.floor, zip: t.zip });
  }
  const order = (floor: PostalFloor): number => (floor === "basement_unknown" ? -1 : floor);
  for (const building of buildings.values()) building.floors.sort((a, b) => order(a.floor) - order(b.floor));
  return [...buildings.values()];
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
