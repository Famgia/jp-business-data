/** Languages the lists carry names in. */
export const LOCALES = ["ja", "vi", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export interface StandardItem {
  code: string;
  label: Record<Locale, string>;
}

/** The shape of a generated data file. */
export interface StandardList {
  key: string;
  /** Changes when the data is regenerated from a newer source, e.g. `cldr-48.0`. */
  version: string;
  /** The standard the codes follow (ISO 3166-1 alpha-2, ISO 4217, BCP 47, JIS X 0401). */
  standard: string;
  source: string;
  licence: string;
  items: StandardItem[];
}

/**
 * Picks one of our locales from a BCP 47 tag: "ja-JP" -> "ja", "vi" -> "vi".
 * Anything else falls back to English.
 */
export function pickLocale(tag: string | undefined): Locale {
  const primary = tag?.split("-")[0]?.toLowerCase();
  return LOCALES.find((locale) => locale === primary) ?? "en";
}

export interface ListApi<Item extends StandardItem = StandardItem> {
  readonly key: string;
  readonly version: string;
  readonly standard: string;
  readonly source: string;
  readonly licence: string;
  /** All items, in the list's order. */
  list(): readonly Item[];
  /** The item with this code, or undefined. Codes are matched case-insensitively. */
  get(code: string): Item | undefined;
  has(code: string): boolean;
  /** The name of an item in a locale (BCP 47 tag; unknown locales give English), or undefined if the code is unknown. */
  name(code: string, locale?: string): string | undefined;
}

export function createListApi<Item extends StandardItem = StandardItem>(data: StandardList): ListApi<Item> {
  const items = data.items as Item[];
  const byCode = new Map(items.map((item) => [item.code.toLowerCase(), item]));
  const get = (code: string): Item | undefined => byCode.get(code.toLowerCase());
  return {
    key: data.key,
    version: data.version,
    standard: data.standard,
    source: data.source,
    licence: data.licence,
    list: () => items,
    get,
    has: (code) => byCode.has(code.toLowerCase()),
    name: (code, locale) => get(code)?.label[pickLocale(locale)],
  };
}
