import { readFileSync } from "node:fs";
import type { D1Like, R2Like } from "../src/env.ts";

// node:sqlite is loaded this way because Vite does not resolve the `node:sqlite` import.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");

/** A D1 stand-in on top of Node's built-in SQLite, with the real migration applied. */
export function createFakeD1(): { db: D1Like; exec: (sql: string) => void } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/0001_postal.sql", import.meta.url), "utf8"));
  const prepare = (sql: string): ReturnType<D1Like["prepare"]> => {
    const statement = sqlite.prepare(sql);
    let values: unknown[] = [];
    const self = {
      bind(...bound: unknown[]) {
        // D1 receives JSON numbers; integers must reach SQLite as integers (LIMIT)
        values = bound.map((v) => (typeof v === "number" && Number.isInteger(v) ? BigInt(v) : v));
        return self;
      },
      async all<T>() {
        return { results: statement.all(...(values as never[])).map((row) => ({ ...row })) as T[] };
      },
      async first<T>() {
        const row = statement.get(...(values as never[]));
        return row ? ({ ...row } as T) : null;
      },
    };
    return self;
  };
  return { db: { prepare }, exec: (sql) => sqlite.exec(sql) };
}

/** An R2 stand-in with a few in-memory files. */
export function createFakeR2(files: Record<string, string>): R2Like {
  const object = (key: string) => ({
    key,
    size: new TextEncoder().encode(files[key]!).length,
    httpEtag: `"etag-${key}"`,
    uploaded: new Date("2026-12-01T00:00:00Z"),
  });
  return {
    async list({ prefix }) {
      return { objects: Object.keys(files).filter((k) => k.startsWith(prefix)).map(object) };
    },
    async get(key) {
      if (!(key in files)) return null;
      return { ...object(key), body: new Response(files[key]).body! };
    },
  };
}
