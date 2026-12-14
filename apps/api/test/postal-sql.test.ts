import { parseJigyosyo, parseUtfKenAll } from "@jp-business-data/jp-postal";
import { describe, expect, it } from "vitest";
import { buildPostalSql, groupIntoFiles, MAX_STATEMENT_BYTES } from "../src/postal-sql.ts";
import { createFakeD1 } from "./fake-d1.ts";
import { CSV, OFFICE_CSV } from "./fixture.ts";

const data = parseUtfKenAll(CSV, "2026-11");

describe("buildPostalSql", () => {
  it("keeps every statement under the D1 limit, even for many rows", () => {
    const many = { ...data, towns: Array.from({ length: 1000 }, (_, i) => ({ ...data.towns[0]!, zip: String(i).padStart(7, "0") })) };
    const statements = buildPostalSql(many);
    for (const statement of statements) expect(new TextEncoder().encode(statement).length).toBeLessThan(MAX_STATEMENT_BYTES);
    expect(statements.filter((s) => s.startsWith("INSERT INTO towns"))).toHaveLength(10);
  });

  it("closes a statement by size when the rows are long", () => {
    const long = { ...data.towns[0]!, note: "い".repeat(2000), raw: { kanji: "あ".repeat(2000), kana: "ア".repeat(2000) } };
    const towns = Array.from({ length: 100 }, (_, i) => ({ ...long, zip: String(i).padStart(7, "0") }));
    const inserts = buildPostalSql({ ...data, towns }).filter((s) => s.startsWith("INSERT INTO towns"));
    expect(inserts.length).toBeGreaterThan(10);
    for (const statement of inserts) expect(new TextEncoder().encode(statement).length).toBeLessThan(MAX_STATEMENT_BYTES);
  });

  it("loads the offices and the new town columns", async () => {
    const { db, exec } = createFakeD1();
    for (const statement of buildPostalSql(data, parseJigyosyo(OFFICE_CSV, "2026-11"))) exec(statement);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM offices").first<{ n: number }>())?.n).toBe(2);
    expect((await db.prepare("SELECT value FROM meta WHERE key = 'office_version'").first<{ value: string }>())?.value).toBe("2026-11");
    const row = await db.prepare("SELECT kind, conditions, island FROM towns WHERE zip = '0600042'").first<{ kind: string; conditions: string; island: number }>();
    expect(row?.kind).toBe("range");
    expect(JSON.parse(row!.conditions)).toEqual([{ type: "chome", from: 1, to: 19 }]);
    const office = await db.prepare("SELECT search FROM offices WHERE zip = '0608661'").first<{ search: string }>();
    expect(office?.search).toContain("北洋銀行");
    expect(office?.search).toContain("ホクヨウギンコウ");
  });

  it("loads into the schema and can be run twice", async () => {
    const { db, exec } = createFakeD1();
    for (let round = 0; round < 2; round++) for (const statement of buildPostalSql(data)) exec(statement);
    const towns = await db.prepare("SELECT COUNT(*) AS n FROM towns").first<{ n: number }>();
    expect(towns?.n).toBe(data.towns.length);
    const version = await db.prepare("SELECT value FROM meta WHERE key = 'postal_version'").first<{ value: string }>();
    expect(version?.value).toBe("2026-11");
  });

  it("escapes quotes", async () => {
    const { db, exec } = createFakeD1();
    const tricky = { ...data, towns: [{ ...data.towns[1]!, name: "O'Hara" }] };
    for (const statement of buildPostalSql(tricky)) exec(statement);
    const row = await db.prepare("SELECT name FROM towns").first<{ name: string }>();
    expect(row?.name).toBe("O'Hara");
  });
});

describe("groupIntoFiles", () => {
  it("never splits a statement and respects the size", () => {
    const files = groupIntoFiles(["aaaa;", "bbbb;", "cccc;"], 12);
    expect(files).toEqual(["aaaa;\nbbbb;\n", "cccc;\n"]);
  });
});
