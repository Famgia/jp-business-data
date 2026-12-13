/**
 * Writes the data files of the four CLDR-based packages (countries, currencies, languages, prefectures):
 * packages/<name>/src/data.ts. Run by hand when the data should move to a newer CLDR; nothing downloads
 * anything at run time.
 *
 *   node scripts/build-cldr-lists.ts <dir with CLDR common/subdivisions/{ja,en,vi}.xml>
 *
 * Sources (Unicode CLDR, licence: Unicode License v3):
 *   - countries, currencies, languages: the CLDR names compiled into this Node's ICU
 *     (`Intl.DisplayNames`; the CLDR version is `process.versions.cldr` and is written into the files);
 *   - prefectures: CLDR `common/subdivisions/<lang>.xml` (`jp01` ... `jp47`) of the same CLDR release,
 *     codes as in JIS X 0401 (01-47). Use the CLDR release that matches `process.versions.cldr`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LANGS = ["ja", "vi", "en"] as const;
type Lang = (typeof LANGS)[number];
type Label = Record<Lang, string>;
interface Item {
  code: string;
  label: Label;
}

const cldr = process.versions.cldr;
const dir = process.argv[2];
if (!dir) throw new Error("give the directory with CLDR subdivisions ja.xml, en.xml, vi.xml");
const packages = new URL("../packages/", import.meta.url);

/** Names in ja, vi, en; a language CLDR has no name in falls back to the English one. */
function names(type: "region" | "currency" | "language", code: string): Partial<Label> {
  const en = new Intl.DisplayNames(["en"], { type, fallback: "none" }).of(code);
  const label: Partial<Label> = {};
  for (const lang of LANGS) label[lang] = new Intl.DisplayNames([lang], { type, fallback: "none" }).of(code) ?? en;
  return label;
}

/** Only the current code: deprecated aliases (BU, YU, iw, in ...) are left out. */
function isCanonical(tag: string, part?: string): boolean {
  try {
    const canonical = Intl.getCanonicalLocales(tag)[0] ?? "";
    return canonical === tag || (part !== undefined && canonical.slice(4) === part);
  } catch {
    return false;
  }
}

// ISO 3166-1 alpha-2: every two-letter code CLDR names, without the codes that are not
// officially assigned in ISO 3166-1 (CLDR macro regions, user-assigned and exceptionally reserved codes)
const NOT_ISO = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "XK", "ZZ", "AC", "CP", "CQ", "DG", "EA", "IC", "TA"]);
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const countries: { code: string; label: Partial<Label> }[] = [];
for (const a of letters)
  for (const b of letters) {
    const code = a + b;
    if (NOT_ISO.has(code) || !isCanonical(`und-${code}`, code)) continue;
    const label = names("region", code);
    if (label.en && label.en !== code) countries.push({ code, label });
  }

// ISO 4217: the currencies ICU lists as supported values
const currencies = Intl.supportedValuesOf("currency").map((code) => ({ code, label: names("currency", code) }));

// BCP 47 language tags: the two-letter ISO 639-1 languages CLDR names, plus the two written forms of Chinese
const lower = letters.toLowerCase();
const languages: { code: string; label: Partial<Label> }[] = [];
for (const a of lower)
  for (const b of lower) {
    const code = a + b;
    if (!isCanonical(code)) continue;
    const label = names("language", code);
    if (label.en && label.en !== code) languages.push({ code, label });
  }
for (const code of ["zh-Hans", "zh-Hant"]) languages.push({ code, label: names("language", code) });

// Prefectures: JIS X 0401 codes 01-47; names from the CLDR subdivision files
function subdivision(lang: Lang): Record<string, string> {
  const text = readFileSync(join(dir!, `${lang}.xml`), "utf8");
  return Object.fromEntries([...text.matchAll(/<subdivision type="jp(\d\d)"[^>]*>([^<]+)</g)].map((m) => [m[1]!, m[2]!]));
}
const sub = { ja: subdivision("ja"), vi: subdivision("vi"), en: subdivision("en") };
const prefectures: { code: string; label: Partial<Label> }[] = [];
for (let n = 1; n <= 47; n++) {
  const code = String(n).padStart(2, "0");
  prefectures.push({ code, label: { ja: sub.ja[code], vi: sub.vi[code], en: sub.en[code] } });
}

function write(pkg: string, key: string, standard: string, all: { code: string; label: Partial<Label> }[]): void {
  const full: Item[] = all.map((item) => {
    for (const lang of LANGS) if (!item.label[lang]) throw new Error(`${key} ${item.code}: no ${lang} name`);
    return { code: item.code, label: item.label as Label };
  });
  // Within one list the names of a language must differ (kept from the KumiBase generator, where the
  // list became select options): a later item with a name an earlier one already has is left out
  // (CLDR names "tw" the same as "ak").
  const seen: Record<Lang, Set<string>> = { ja: new Set(), vi: new Set(), en: new Set() };
  const items = full.filter((item) => {
    if (LANGS.some((lang) => seen[lang].has(item.label[lang]))) {
      console.log(`${key} ${item.code}: same name as an earlier item, left out`);
      return false;
    }
    for (const lang of LANGS) seen[lang].add(item.label[lang]);
    return true;
  });
  const list = { key, version: `cldr-${cldr}`, standard, source: `Unicode CLDR ${cldr}`, licence: "Unicode License v3", items };
  const text =
    `/** Generated by scripts/build-cldr-lists.ts from Unicode CLDR ${cldr} (Unicode License v3). Do not edit. */\n` +
    `import type { StandardList } from "@jp-business-data/standard-list";\n\n` +
    `export const list: StandardList = ${JSON.stringify(list, null, 1)};\n`;
  writeFileSync(new URL(`${pkg}/src/data.ts`, packages), text);
  console.log(`${pkg}: ${items.length}`);
}
write("prefectures", "jp_prefecture", "JIS X 0401", prefectures);
write("countries", "country", "ISO 3166-1 alpha-2", countries);
write("currencies", "currency", "ISO 4217", currencies);
write("languages", "language", "BCP 47", languages);
