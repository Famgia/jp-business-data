export interface PostalPrefecture {
  /** JIS X 0401 code, "01".."47". */
  code: string;
  name: string;
  kana: string;
}

export interface PostalCity {
  /** 地方公共団体コード (JIS X 0402), 5 digits; the first two are the prefecture code. */
  code: string;
  prefectureCode: string;
  /** As Japan Post writes it, including the 郡 for towns and villages, e.g. 石狩郡当別町. */
  name: string;
  kana: string;
}

/**
 * What a row of utf_ken_all.csv is. Every row gets exactly one kind.
 *   whole_city      the code covers the whole municipality (以下に掲載がない場合 / …の次に番地がくる場合 / …一円)
 *   town            a plain 町域 without a bracket
 *   building        a building whose floor is unknown (地階・階層不明): the code for the building as a whole
 *   building_floor  one floor of a building that has a code per floor (…（１階）)
 *   range           a bracket with 丁目 / 番地 / 地割 numbers (parsed into `conditions`)
 *   area            a bracket that only lists names (小字 and the like)
 *   other           その他, 次のビルを除く, a pure exclusion (…を除く), or a bracket that is not structured
 */
export type PostalKind = "whole_city" | "town" | "building" | "building_floor" | "range" | "area" | "other";

/** `basement_unknown` is 「地階・階層不明」: the building's own code. */
export type PostalFloor = number | "basement_unknown";

/**
 * One part of the bracket of a 町域. Numbers are ASCII (NFKC); lot numbers keep their hyphens as strings ("1-13").
 * Any part may carry `except`: what is taken out of it (「…を除く」, 「…」以外).
 */
export type PostalCondition = (
  | { type: "chome"; from: number; to: number }
  | { type: "lot"; from: string; to?: string; /** 「N番地以上」: no upper end */ open?: boolean }
  | { type: "jiwari"; from: number; to: number; /** the name before the number, e.g. 柳沢 */ area?: string }
  | { type: "name"; value: string; kana?: string; /** the 「…」 after the name */ detail?: string; detailKana?: string }
  /** The whole 町域, minus `except` (a bracket that only says 「…を除く」). */
  | { type: "whole" }
  /** 「その他」: everything that the other rows of the same 町域 do not list. */
  | { type: "rest" }
  /** 「次のビルを除く」: the 町域 without the buildings that have their own codes. */
  | { type: "except_buildings" }
  /** Not understood; the text is kept as written. */
  | { type: "text"; value: string }
) & { except?: PostalCondition[] };

/** Columns 10 to 13 of utf_ken_all.csv. */
export interface PostalFlags {
  /** 10: 一町域が二以上の郵便番号で表される場合 */
  splitAcrossZips: boolean;
  /** 11: 小字毎に番地が起番されている町域 */
  lotRestartsPerKoaza: boolean;
  /** 12: 丁目を有する町域 */
  hasChome: boolean;
  /** 13: 一つの郵便番号で二以上の町域を表す場合 */
  multipleTowns: boolean;
}

/** Columns 14 and 15. Only set when the row was changed in the month of the data. */
export interface PostalUpdate {
  /** 1 = changed (added or modified), 2 = abolished (only in Japan Post's abolished-data file). */
  status: number;
  /** 1 市政・区政・町政・分区・政令指定都市施行, 2 住居表示の実施, 3 区画整理, 4 郵便区調整等, 5 訂正, 6 廃止. */
  reason: number;
}

/** One row of the cleaned file: a 郵便番号 and the 町域 it covers. Several rows can share a code. */
export interface PostalTown {
  /** 7 digits, no hyphen. */
  zip: string;
  cityCode: string;
  kind: PostalKind;
  /** 町域 without the bracket and without the building; empty for `whole_city` (and for a building whose town is unknown). */
  name: string;
  kana: string;
  /** The bracket text as written (several brackets joined with "／"); empty if none. */
  note: string;
  /** The row exactly as Japan Post wrote it (a bracket continued on the next row is joined). */
  raw: { kanji: string; kana: string };
  /** Building name (with 「（高層棟）」 and the like); empty unless kind is building / building_floor. */
  building: string;
  buildingKana: string;
  floor: PostalFloor | null;
  /** The bracket parsed; empty when there is none or it is only a floor. */
  conditions: PostalCondition[];
  flags: PostalFlags;
  update: PostalUpdate | null;
  /** In a 離島 (see README for the rule). */
  island: boolean;
}

export interface PostalData {
  /** Japan Post update month, "YYYY-MM". */
  version: string;
  source: string;
  licence: string;
  prefectures: PostalPrefecture[];
  cities: PostalCity[];
  towns: PostalTown[];
}

/** An address record with its city and prefecture. `source` tells it apart from an office record. */
export interface PostalRecord extends Omit<PostalTown, "cityCode" | "name" | "kana"> {
  source: "address";
  prefecture: PostalPrefecture;
  city: PostalCity;
  /** 町域 (the `name` of the row). */
  town: string;
  townKana: string;
}

/** One building with all of its floor codes (from the rows of kind building / building_floor). */
export interface PostalBuilding {
  cityCode: string;
  town: string;
  townKana: string;
  building: string;
  buildingKana: string;
  /** `basement_unknown` first, then the floors in ascending order. */
  floors: { floor: PostalFloor; zip: string }[];
}

// --- 事業所の個別郵便番号 (jigyosyo) -------------------------------------------------------------

/** company = 大口事業所, po_box = 私書箱 (column 11). */
export type PostalOfficeType = "company" | "po_box";

/** One row of Japan Post's 事業所の個別郵便番号: a code that belongs to one large business or building. */
export interface PostalOffice {
  /** 個別郵便番号, 7 digits. */
  zip: string;
  cityCode: string;
  prefecture: string;
  city: string;
  town: string;
  /** 番地等 as written (the box number stays in the brackets). */
  street: string;
  /** The text in the brackets of `street` (e.g. 札幌中央郵便局私書箱第２９号); empty if none. */
  box: string;
  name: string;
  /** Full-width katakana (Japan Post writes half-width). */
  nameKana: string;
  type: PostalOfficeType;
  /** 取扱局 */
  handlingOffice: string;
  /** Column 12, as Japan Post defines it (複数番号の有無), 0 = none. */
  multiple: number;
  /** Column 13, as Japan Post defines it (修正コード), 0 = none. */
  change: number;
}

export interface OfficeData {
  version: string;
  source: string;
  licence: string;
  offices: PostalOffice[];
}

export interface PostalOfficeRecord {
  source: "office";
  zip: string;
  prefecture: { code: string; name: string };
  city: { code: string; name: string };
  town: string;
  street: string;
  box: string;
  name: string;
  nameKana: string;
  type: PostalOfficeType;
  handlingOffice: string;
  multiple: number;
  change: number;
}
