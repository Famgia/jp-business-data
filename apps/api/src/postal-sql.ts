import { flagsToBits, officeHaystack, PostalIndex, updateToCode, type OfficeData, type PostalData } from "@jp-business-data/jp-postal";

/** D1 allows a statement of 100,000 bytes and 100 bound parameters; we write literals, so only the size matters. */
export const MAX_STATEMENT_BYTES = 90_000;
const MAX_ROWS_PER_STATEMENT = 100;

const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** INSERTs of at most 100 rows each, and each under the statement size: a statement is closed before it gets too big. */
function insertAll(table: string, columns: string[], rows: string[][]): string[] {
  const statements: string[] = [];
  const head = `INSERT INTO ${table} (${columns.join(", ")}) VALUES\n`;
  let values: string[] = [];
  let size = byteLength(head) + 1;
  const flush = (): void => {
    if (values.length > 0) statements.push(`${head}${values.join(",\n")};`);
    values = [];
    size = byteLength(head) + 1;
  };
  for (const row of rows) {
    const value = `(${row.join(", ")})`;
    const bytes = byteLength(value) + 2;
    if (bytes + byteLength(head) + 1 > MAX_STATEMENT_BYTES) throw new Error(`one ${table} row is over ${MAX_STATEMENT_BYTES} bytes`);
    if (values.length >= MAX_ROWS_PER_STATEMENT || size + bytes > MAX_STATEMENT_BYTES) flush();
    values.push(value);
    size += bytes;
  }
  flush();
  return statements;
}

/**
 * The SQL that replaces the postal tables of D1 with `data` (and `offices` when given): deletes of the old rows,
 * then inserts of at most 100 rows each. The first statements delete, so running the files again from the first
 * one is safe.
 */
export function buildPostalSql(data: PostalData, offices?: OfficeData): string[] {
  const index = new PostalIndex(data);
  const num = (n: number): string => String(Math.trunc(n));
  return [
    "DELETE FROM offices;",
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
      ["zip", "city_code", "kind", "name", "kana", "note", "raw_kanji", "raw_kana", "building", "building_kana", "floor", "conditions", "flags", "upd", "island", "search"],
      data.towns.map((t) => {
        const hay = index.haystack(t);
        return [
          quote(t.zip),
          quote(t.cityCode),
          quote(t.kind),
          quote(t.name),
          quote(t.kana),
          quote(t.note),
          quote(t.raw.kanji),
          quote(t.raw.kana),
          quote(t.building),
          quote(t.buildingKana),
          t.floor === null ? "NULL" : quote(String(t.floor)),
          quote(JSON.stringify(t.conditions)),
          num(flagsToBits(t.flags)),
          num(updateToCode(t.update)),
          t.island ? "1" : "0",
          quote(`${hay.kanji} ${hay.kana}`),
        ];
      }),
    ),
    ...insertAll(
      "offices",
      ["zip", "city_code", "prefecture", "city", "town", "street", "box", "name", "name_kana", "type", "handling_office", "multiple", "change_code", "search"],
      (offices?.offices ?? []).map((o) => {
        const hay = officeHaystack(o);
        return [
          quote(o.zip),
          quote(o.cityCode),
          quote(o.prefecture),
          quote(o.city),
          quote(o.town),
          quote(o.street),
          quote(o.box),
          quote(o.name),
          quote(o.nameKana),
          quote(o.type),
          quote(o.handlingOffice),
          num(o.multiple),
          num(o.change),
          quote(`${hay.kanji} ${hay.kana}`),
        ];
      }),
    ),
    `INSERT OR REPLACE INTO meta (key, value) VALUES ('postal_version', ${quote(data.version)});`,
    ...(offices ? [`INSERT OR REPLACE INTO meta (key, value) VALUES ('office_version', ${quote(offices.version)});`] : []),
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
