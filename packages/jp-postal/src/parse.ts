import { parseCsvLine } from "./csv.ts";
import { isIsland } from "./islands.ts";
import type {
  PostalCity,
  PostalCondition,
  PostalData,
  PostalFloor,
  PostalKind,
  PostalPrefecture,
  PostalTown,
} from "./types.ts";

export const SOURCE = "Japan Post utf_ken_all.csv (https://www.post.japanpost.jp/zipcode/dl/utf-zip.html)";
export const LICENCE = "Japan Post claims no copyright on the postal code data and allows free distribution";

// Columns of utf_ken_all.csv (0-based).
const COL = {
  cityCode: 0,
  zip: 2,
  prefKana: 3,
  cityKana: 4,
  townKana: 5,
  pref: 6,
  city: 7,
  town: 8,
  splitAcrossZips: 9,
  lotRestartsPerKoaza: 10,
  hasChome: 11,
  multipleTowns: 12,
  updateStatus: 13,
  updateReason: 14,
} as const;

/*
 * Cleaning rules, decided on the kanji text of 町域 (the kana is cut the same way). Every row gets one kind.
 *
 *  1. 「以下に掲載がない場合」, 「<市区町村>の次に番地がくる場合」, 「<市区町村>一円」       -> whole_city, empty name
 *  2. no bracket                                                                    -> town
 *     (a bracket-less list of 地割 such as 「湯本２９地割、湯本３０地割」               -> range)
 *  3. last bracket is a floor (「１階」) or 「地階・階層不明」                        -> building_floor / building
 *     The text before the bracket is town + building name; the town is found among the other 町域 names of the
 *     same city (the one written as 「X（次のビルを除く）」 first, then the longest other name that is a prefix).
 *     A bracket before the floor (「（高層棟）」) stays in the building name.
 *  4. 「（その他）」                                                                  -> other, [rest]
 *  5. 「（次のビルを除く）」                                                          -> other, [except_buildings]
 *  6. any other bracket: split at 「、」 (not inside 「」), each part is parsed into a condition:
 *       丁目 range, 番地 / 番 range (with hyphens), N番地以上, 地割 range, a name, a name with 「…」 detail,
 *       a part with 「…を除く」 or 「…」以外 (kept as `except` of that part), anything else as `text`.
 *     A last part ending in 「を除く」 without 「」 excludes the whole list -> other, [whole + except].
 *     Kind: any 丁目/番地/地割 part -> range; only names -> area; otherwise other.
 *  A bracket that is not closed or has text after it, or two brackets that are not a floor: other, text.
 */

export type Base = { kanji: string; kana: string; strong: boolean };

const DIG = "[0-9０-９]";
const HY = "[-−‐‑–—－]";
const TILDE = "[〜～~]";
const LOT = `${DIG}+(?:${HY}${DIG}+)*`;
const RE_CHOME = new RegExp(`^(${DIG}+)(?:${TILDE}(${DIG}+))?丁目$`);
const RE_JIWARI = new RegExp(`^(\\D*?)第?(${DIG}+)地割(?:${TILDE}(\\D*?)第?(${DIG}+)地割)?$`);
const RE_LOT_OPEN = new RegExp(`^(${LOT})番地?以上$`);
const RE_LOT = new RegExp(`^(${LOT})(?:${TILDE}(${LOT}))?(?:番地|番)?$`);
const RE_BARE_NUMBER = new RegExp(`^${DIG}+(?:${TILDE}${DIG}+)?$`);
const RE_FLOOR = new RegExp(`^(${DIG}+)階$`);
const RE_CHOME_THEN_NUMBER = new RegExp(`丁目${DIG}`);
const RE_ANY_DIGIT = new RegExp(DIG);
const RE_HYPHENS = new RegExp(HY, "g");

const num = (text: string): number => Number(text.normalize("NFKC"));
const lot = (text: string): string => text.normalize("NFKC").replace(RE_HYPHENS, "-");
const cut = (text: string): string => {
  const i = text.indexOf("（");
  return i < 0 ? text : text.slice(0, i);
};

/** `head（a）（b）` -> head and the contents of the brackets. undefined when a bracket is not closed or text follows. */
export function splitBrackets(text: string): { head: string; groups: string[] } | undefined {
  const open = text.indexOf("（");
  if (open < 0) return { head: text, groups: [] };
  const groups: string[] = [];
  let i = open;
  while (i < text.length && text[i] === "（") {
    let depth = 0;
    let j = i;
    for (; j < text.length; j++) {
      if (text[j] === "（") depth++;
      else if (text[j] === "）") {
        depth--;
        if (depth === 0) break;
      }
    }
    if (j >= text.length) return undefined;
    groups.push(text.slice(i + 1, j));
    i = j + 1;
  }
  if (i !== text.length) return undefined;
  return { head: text.slice(0, open), groups };
}

/** Splits at 「、」 that is not inside 「」 or ＜＞ (the kana side writes ＜＞ for 「」). */
export function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "「" || ch === "＜") depth++;
    else if ((ch === "」" || ch === "＞") && depth > 0) depth--;
    if (ch === "、" && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}

function parseSimple(item: string): PostalCondition {
  let m = RE_CHOME.exec(item);
  if (m) return { type: "chome", from: num(m[1]!), to: num(m[2] ?? m[1]!) };
  m = RE_JIWARI.exec(item);
  if (m && (m[3] === undefined || m[3] === "" || m[3] === m[1])) {
    return { type: "jiwari", from: num(m[2]!), to: num(m[4] ?? m[2]!), ...(m[1] ? { area: m[1] } : {}) };
  }
  m = RE_LOT_OPEN.exec(item);
  if (m) return { type: "lot", from: lot(m[1]!), open: true };
  m = RE_LOT.exec(item);
  if (m) return { type: "lot", from: lot(m[1]!), ...(m[2] ? { to: lot(m[2]) } : {}) };
  if (item === "その他") return { type: "rest" };
  if (!RE_ANY_DIGIT.test(item)) return { type: "name", value: item };
  return { type: "text", value: item };
}

const RE_QUOTED = /^([^「」]*)「([^「」]*)」([^「」]*)$/;

function parseItem(item: string): PostalCondition {
  const quoted = RE_QUOTED.exec(item);
  if (!quoted) return parseSimple(item);
  const head = quoted[1]!;
  const inner = quoted[2]!;
  const tail = quoted[3]!;
  if (head !== "") {
    const excluded = inner.endsWith("を除く") ? inner.slice(0, -"を除く".length) : undefined;
    if ((excluded !== undefined && tail === "") || (excluded === undefined && tail === "以外")) {
      const base = parseSimple(head);
      if (base.type !== "text") return { ...base, except: parseList(excluded ?? inner) };
    } else if (excluded === undefined && tail === "" && !RE_ANY_DIGIT.test(head)) {
      return { type: "name", value: head, detail: inner };
    }
  }
  return { type: "text", value: item };
}

/** 「１、２丁目」: the parts before the last one that are bare numbers take the 丁目 of the last part. */
function withUnit(items: string[]): string[] {
  const last = items[items.length - 1];
  if (items.length < 2 || last === undefined || !RE_CHOME.test(last)) return items;
  return items.map((item, i) => (i < items.length - 1 && RE_BARE_NUMBER.test(item) ? `${item}丁目` : item));
}

function parseList(text: string): PostalCondition[] {
  return withUnit(splitTop(text)).map(parseItem);
}

/** Parses the contents of one bracket (kanji) into conditions. */
export function parseConditions(content: string): PostalCondition[] {
  // 「３丁目５、１３−４番地」: the numbers after the 丁目 belong to it; not split further
  if (RE_CHOME_THEN_NUMBER.test(content)) return [{ type: "text", value: content }];
  const items = splitTop(content);
  const last = items[items.length - 1]!;
  if (last.endsWith("を除く") && !last.includes("「")) {
    const rest = [...items.slice(0, -1), last.slice(0, -"を除く".length)];
    return [{ type: "whole", except: withUnit(rest).map(parseItem) }];
  }
  return withUnit(items).map(parseItem);
}

/** Puts the kana of names next to the kanji ones when both sides have the same number of parts. */
function attachKana(conditions: PostalCondition[], kanaContent: string | undefined): void {
  if (kanaContent === undefined || conditions.some((c) => c.type === "whole")) return;
  const kanaItems = splitTop(kanaContent);
  if (kanaItems.length !== conditions.length) return;
  conditions.forEach((condition, i) => {
    if (condition.type !== "name") return;
    const kana = kanaItems[i]!;
    const m = /^([^＜]*)＜([^＞]*)＞$/.exec(kana);
    if (m) {
      condition.kana = m[1] ?? "";
      if (condition.detail !== undefined) condition.detailKana = m[2] ?? "";
    } else condition.kana = kana;
  });
}

function kindOf(conditions: PostalCondition[]): PostalKind {
  if (conditions.some((c) => c.type === "whole")) return "other";
  if (conditions.some((c) => c.type === "chome" || c.type === "lot" || c.type === "jiwari")) return "range";
  if (conditions.every((c) => c.type === "name" || c.type === "rest")) return "area";
  return "other";
}

function floorOf(groups: string[]): PostalFloor | undefined {
  const last = groups[groups.length - 1];
  if (last === undefined) return undefined;
  if (last === "地階・階層不明") return "basement_unknown";
  const m = RE_FLOOR.exec(last);
  return m ? num(m[1]!) : undefined;
}

type Classified = Pick<PostalTown, "kind" | "name" | "kana" | "note" | "building" | "buildingKana" | "floor" | "conditions">;

const EMPTY: Omit<Classified, "kind"> = { name: "", kana: "", note: "", building: "", buildingKana: "", floor: null, conditions: [] };

/** A list of 地割 without a bracket: 「柳沢７０地割、柳沢７１地割」, 「野々宿６０地割〜野々宿６２地割」. */
function bareJiwari(kanji: string, kana: string): Classified | undefined {
  if (!kanji.includes("地割")) return undefined;
  const items = splitTop(kanji);
  if (items.length < 2 && !new RegExp(TILDE).test(kanji)) return undefined;
  const conditions = items.map(parseItem);
  if (!conditions.every((c) => c.type === "jiwari")) return undefined;
  const areas = new Set(conditions.map((c) => (c.type === "jiwari" ? (c.area ?? "") : "")));
  const name = areas.size === 1 ? [...areas][0]! : "";
  const kanaName = name === "" ? "" : (kana.split(new RegExp(`${DIG}|第`))[0] ?? "");
  return { kind: "range", ...EMPTY, name, kana: kanaName, note: kanji, conditions };
}

/**
 * The cleaning of one row (see the rules above). `findBase` finds the 町域 that a building name starts with
 * (see `parseUtfKenAll`); without it a building keeps its whole name as the building name.
 */
export function classifyTown(
  kanji: string,
  kana: string,
  cityName: string,
  findBase: (head: string, kanaHead: string) => Base | undefined = () => undefined,
): Classified {
  const base = kanji.endsWith("一円") ? kanji.slice(0, -2) : undefined;
  if (
    kanji === "以下に掲載がない場合" ||
    kanji.endsWith("の次に番地がくる場合") ||
    (base !== undefined && base !== "" && cityName.endsWith(base))
  ) {
    return { kind: "whole_city", ...EMPTY };
  }

  const parts = splitBrackets(kanji);
  if (!parts) return { kind: "other", ...EMPTY, name: kanji, kana: cut(kana), conditions: [{ type: "text", value: kanji }] };
  const kanaParts = splitBrackets(kana);
  const kanaHead = kanaParts ? kanaParts.head : cut(kana);
  const { head, groups } = parts;

  if (groups.length === 0) {
    return bareJiwari(kanji, kana) ?? { kind: "town", ...EMPTY, name: head, kana: kanaHead };
  }

  const floor = floorOf(groups);
  if (floor !== undefined) {
    const wings = groups.slice(0, -1);
    const kanaWings = kanaParts && kanaParts.groups.length === groups.length ? kanaParts.groups.slice(0, -1) : [];
    const split = findBase(head, kanaHead);
    return {
      kind: floor === "basement_unknown" ? "building" : "building_floor",
      name: split ? split.kanji : "",
      kana: split ? split.kana : "",
      note: groups.join("／"),
      building: (split ? head.slice(split.kanji.length) : head) + wings.map((w) => `（${w}）`).join(""),
      buildingKana: (split ? kanaHead.slice(split.kana.length) : kanaHead) + kanaWings.map((w) => `（${w}）`).join(""),
      floor,
      conditions: [],
    };
  }

  if (groups.length > 1) {
    return {
      kind: "other",
      ...EMPTY,
      name: head,
      kana: kanaHead,
      note: groups.join("／"),
      conditions: groups.map((value) => ({ type: "text", value })),
    };
  }

  const content = groups[0]!;
  const common = { ...EMPTY, name: head, kana: kanaHead, note: content };
  if (content === "その他") return { kind: "other", ...common, conditions: [{ type: "rest" }] };
  if (content === "次のビルを除く") return { kind: "other", ...common, conditions: [{ type: "except_buildings" }] };
  const conditions = parseConditions(content);
  attachKana(conditions, kanaParts?.groups[0]);
  return { kind: kindOf(conditions), ...common, conditions };
}

const unclosed = (text: string): boolean => text.includes("（") && !text.includes("）");

/** Parses the text of utf_ken_all.csv into the cleaned data. `version` is the Japan Post update month, "YYYY-MM". */
export function parseUtfKenAll(csv: string, version: string): PostalData {
  const rows = csv
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map(parseCsvLine);

  // 1. join the continuation rows of a bracket that is not closed
  const entries: { row: string[]; kanji: string; kana: string }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length < 9) throw new Error(`line ${i + 1}: expected at least 9 columns, got ${row.length}`);
    if (!/^\d{5}$/.test(row[COL.cityCode]!) || !/^\d{7}$/.test(row[COL.zip]!)) throw new Error(`line ${i + 1}: bad code`);
    let kanji = row[COL.town]!;
    let kana = row[COL.townKana]!;
    while (unclosed(kanji) && i + 1 < rows.length && rows[i + 1]![COL.zip] === row[COL.zip]) {
      i++;
      kanji += rows[i]![COL.town]!;
      kana += rows[i]![COL.townKana]!;
    }
    entries.push({ row, kanji, kana });
  }

  // 2. the 町域 names of every city: a building name starts with one of them
  const basesByCity = new Map<string, Map<string, Base>>();
  for (const { row, kanji, kana } of entries) {
    const parts = splitBrackets(kanji);
    if (!parts || parts.head === "" || floorOf(parts.groups) !== undefined) continue;
    const cityCode = row[COL.cityCode]!;
    let bases = basesByCity.get(cityCode);
    if (!bases) basesByCity.set(cityCode, (bases = new Map()));
    const strong = parts.groups.length === 1 && parts.groups[0] === "次のビルを除く";
    const known = bases.get(parts.head);
    if (known) known.strong ||= strong;
    else bases.set(parts.head, { kanji: parts.head, kana: cut(kana), strong });
  }
  const finder =
    (cityCode: string) =>
    (head: string, kanaHead: string): Base | undefined => {
      let best: Base | undefined;
      for (const base of basesByCity.get(cityCode)?.values() ?? []) {
        if (head.length <= base.kanji.length || !head.startsWith(base.kanji)) continue;
        if (kanaHead.length <= base.kana.length || !kanaHead.startsWith(base.kana)) continue;
        if (!best || (base.strong && !best.strong) || (base.strong === best.strong && base.kanji.length > best.kanji.length)) best = base;
      }
      return best;
    };

  // 3. classify every row
  const prefectures = new Map<string, PostalPrefecture>();
  const cities = new Map<string, PostalCity>();
  const towns: PostalTown[] = [];
  for (const { row, kanji, kana } of entries) {
    const cityCode = row[COL.cityCode]!;
    const prefectureCode = cityCode.slice(0, 2);
    if (!prefectures.has(prefectureCode))
      prefectures.set(prefectureCode, { code: prefectureCode, name: row[COL.pref]!, kana: row[COL.prefKana]! });
    if (!cities.has(cityCode))
      cities.set(cityCode, { code: cityCode, prefectureCode, name: row[COL.city]!, kana: row[COL.cityKana]! });

    const status = Number(row[COL.updateStatus] ?? 0);
    const reason = Number(row[COL.updateReason] ?? 0);
    towns.push({
      zip: row[COL.zip]!,
      cityCode,
      ...classifyTown(kanji, kana, row[COL.city]!, finder(cityCode)),
      raw: { kanji, kana },
      flags: {
        splitAcrossZips: row[COL.splitAcrossZips] === "1",
        lotRestartsPerKoaza: row[COL.lotRestartsPerKoaza] === "1",
        hasChome: row[COL.hasChome] === "1",
        multipleTowns: row[COL.multipleTowns] === "1",
      },
      update: (status || reason) && Number.isInteger(status) && Number.isInteger(reason) ? { status, reason } : null,
      island: isIsland(cityCode, kanji),
    });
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
