import { parseUtfKenAll } from "@jp-business-data/jp-postal";
import { describe, expect, it } from "vitest";
import { buildPostalSql, groupIntoFiles, MAX_STATEMENT_BYTES } from "../src/postal-sql.ts";
import { createFakeD1 } from "./fake-d1.ts";
import { CSV } from "./fixture.ts";

const data = parseUtfKenAll(CSV, "2026-11");

describe("buildPostalSql", () => {
  it("keeps every statement under the D1 limit, even for many rows", () => {
    const many = { ...data, towns: Array.from({ length: 1000 }, (_, i) => ({ ...data.towns[0]!, zip: String(i).padStart(7, "0") })) };
    const statements = buildPostalSql(many);
    for (const statement of statements) expect(new TextEncoder().encode(statement).length).toBeLessThan(MAX_STATEMENT_BYTES);
    expect(statements.filter((s) => s.startsWith("INSERT INTO towns"))).toHaveLength(10);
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
