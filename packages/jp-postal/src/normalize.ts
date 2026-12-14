/** Hiragana (U+3041..U+3096) to katakana: the code point is 0x60 higher. */
function hiraganaToKatakana(text: string): string {
  return text.replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
}

const SMALL_KANA = "ァィゥェォッャュョヮ";
const LARGE_KANA = "アイウエオツヤユヨワ";

/** Small kana to large (ッ -> ツ): Japan Post's office file writes large kana where the address file writes small ones. */
function foldSmallKana(text: string): string {
  return text.replace(/[ァィゥェォッャュョヮ]/g, (ch) => LARGE_KANA[SMALL_KANA.indexOf(ch)]!);
}

/**
 * The form both the search text and the searched text are put in:
 * NFKC (full-width digits/letters and half-width kana become normal), lower case,
 * hiragana turned into katakana, small kana turned into large ones, an ASCII hyphen after a katakana
 * read as the long vowel mark ー (the office file writes it so), runs of spaces collapsed.
 */
export function normalizeSearchText(text: string): string {
  const kana = foldSmallKana(hiraganaToKatakana(text.normalize("NFKC").toLowerCase()));
  return kana.replace(/(?<=[ァ-ヶ])-/g, "ー").replace(/\s+/g, " ").trim();
}

/**
 * A 郵便番号 as 7 digits: accepts "100-0001", "１００−０００１", "〒1000001".
 * Returns undefined when the text is not 7 digits.
 */
export function normalizeZip(text: string): string | undefined {
  const digits = text.normalize("NFKC").replace(/[\s〒\-‐‑–—−ー]/g, "");
  return /^\d{7}$/.test(digits) ? digits : undefined;
}

/**
 * Splits a search text into terms (separated by spaces). A term that is only digits and hyphens
 * is a zip prefix ("100-00" -> "10000"); the other terms are normalised text.
 */
export function searchTerms(text: string): { zipPrefixes: string[]; words: string[] } {
  const zipPrefixes: string[] = [];
  const words: string[] = [];
  for (const term of normalizeSearchText(text).split(" ")) {
    if (term === "") continue;
    if (/^[\d-]+$/.test(term)) zipPrefixes.push(term.replace(/-/g, ""));
    else words.push(term);
  }
  return { zipPrefixes, words };
}
