import { PostalIndex, type PostalData } from "@jp-business-data/jp-postal";

/** D1 allows a statement of 100,000 bytes and 100 bound parameters; we write literals, so only the size matters. */
export const MAX_STATEMENT_BYTES = 90_000;
const ROWS_PER_STATEMENT = 100;

const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const byteLength = (text: string): number => new TextEncoder().encode(text).length;

function insertAll(table: string, columns: string[], rows: string[][]): string[] {
  const statements: string[] = [];
  const head = `INSERT INTO ${table} (${columns.join(", ")}) VALUES\n`;
  for (let i = 0; i < rows.length; i += ROWS_PER_STATEMENT) {
    const values = rows.slice(i, i + ROWS_PER_STATEMENT).map((row) => `(${row.join(", ")})`);
    const statement = `${head}${values.join(",\n")};`;
    if (byteLength(statement) > MAX_STATEMENT_BYTES) throw new Error(`a ${table} statement is over ${MAX_STATEMENT_BYTES} bytes`);
    statements.push(statement);
  }
  return statements;
}

/**
 * The SQL that replaces the postal tables of D1 with `data`: a delete of the old rows, then inserts of at most
 * 100 rows each. The first statements delete, so running the files again from the first one is safe.
 */
export function buildPostalSql(data: PostalData): string[] {
  const index = new PostalIndex(data);
  return [
    "DELETE FROM towns;",
    "DELETE FROM cities;",
    "DELETE FROM prefectures;",
    ...insertAll("prefectures", ["code", "name", "kana"], data.prefectures.map((p) => [quote(p.code), quote(p.name), quote(p.kana)])),
    ...insertAll(
      "cities",
      ["code", "pref_code", "name", "kana"],
      data.cities.map((c) => [quote(c.code), quote(c.prefectureCode), quote(c.name), quote(c.kana)]),
    ),
    ...insertAll(
      "towns",
      ["zip", "city_code", "name", "kana", "note", "search"],
      data.towns.map((t) => {
        const hay = index.haystack(t);
        return [quote(t.zip), quote(t.cityCode), quote(t.name), quote(t.kana), quote(t.note), quote(`${hay.kanji} ${hay.kana}`)];
      }),
    ),
    `INSERT OR REPLACE INTO meta (key, value) VALUES ('postal_version', ${quote(data.version)});`,
  ];
}

/** Groups statements into files of about `maxBytes` (a statement is never split). */
export function groupIntoFiles(statements: string[], maxBytes = 2_000_000): string[] {
  const files: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const statement of statements) {
    const bytes = byteLength(statement) + 1;
    if (size + bytes > maxBytes && current.length > 0) {
      files.push(current.join("\n") + "\n");
      current = [];
      size = 0;
    }
    current.push(statement);
    size += bytes;
  }
  if (current.length > 0) files.push(current.join("\n") + "\n");
  return files;
}
