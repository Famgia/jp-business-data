import { normalizeZip, searchTerms } from "@jp-business-data/jp-postal";
import { Hono } from "hono";
import type { Bindings } from "./env.ts";
import { problem } from "./problem.ts";

const BASE = "/api/postal/v1";
const MAX_TERMS = 8; // each term is one bound parameter; D1 allows 100 per query
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

interface RecordRow {
  zip: string;
  town: string;
  town_kana: string;
  note: string;
  city_code: string;
  city_name: string;
  city_kana: string;
  pref_code: string;
  pref_name: string;
  pref_kana: string;
}

const RECORD_SELECT = `SELECT t.zip, t.name AS town, t.kana AS town_kana, t.note,
  c.code AS city_code, c.name AS city_name, c.kana AS city_kana,
  p.code AS pref_code, p.name AS pref_name, p.kana AS pref_kana
FROM towns t JOIN cities c ON c.code = t.city_code JOIN prefectures p ON p.code = c.pref_code`;

const toRecord = (row: RecordRow) => ({
  zip: row.zip,
  prefecture: { code: row.pref_code, name: row.pref_name, kana: row.pref_kana },
  city: { code: row.city_code, name: row.city_name, kana: row.city_kana },
  town: row.town,
  townKana: row.town_kana,
  note: row.note,
});

/** `%`, `_` and `\` are special in LIKE; we use `\` as the escape character. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

export function postalRoutes(): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get(BASE, (c) =>
    c.json({
      dataset: "postal",
      version: c.env.POSTAL_VERSION,
      source: "Japan Post utf_ken_all.csv",
      licence: "Japan Post claims no copyright on the postal code data and allows free distribution",
      links: {
        prefectures: `${BASE}/prefectures`,
        codes: `${BASE}/codes/{code}`,
        search: `${BASE}/search?q={text}`,
        downloads: `${BASE}/downloads`,
      },
    }),
  );

  app.get(`${BASE}/prefectures`, async (c) => {
    const { results } = await c.env.DB.prepare("SELECT code, name, kana FROM prefectures ORDER BY code").all();
    return c.json({ version: c.env.POSTAL_VERSION, prefectures: results });
  });

  app.get(`${BASE}/prefectures/:pref/cities`, async (c) => {
    const pref = c.req.param("pref");
    if (!/^\d{2}$/.test(pref)) return problem(400, "Bad request", "The prefecture code is 2 digits (JIS X 0401), e.g. 13.");
    const { results } = await c.env.DB.prepare("SELECT code, name, kana FROM cities WHERE pref_code = ? ORDER BY code")
      .bind(pref)
      .all();
    if (results.length === 0) return problem(404, "Not found", `No prefecture with code "${pref}".`);
    return c.json({ version: c.env.POSTAL_VERSION, prefectureCode: pref, cities: results });
  });

  app.get(`${BASE}/cities/:city/towns`, async (c) => {
    const city = c.req.param("city");
    if (!/^\d{5}$/.test(city)) return problem(400, "Bad request", "The city code is 5 digits, e.g. 13101.");
    const { results } = await c.env.DB.prepare(
      "SELECT zip, name AS town, kana AS townKana, note FROM towns WHERE city_code = ? ORDER BY id",
    )
      .bind(city)
      .all();
    if (results.length === 0) return problem(404, "Not found", `No city with code "${city}".`);
    return c.json({ version: c.env.POSTAL_VERSION, cityCode: city, towns: results });
  });

  app.get(`${BASE}/codes/:code`, async (c) => {
    const raw = c.req.param("code");
    const zip = normalizeZip(raw);
    if (!zip) return problem(400, "Bad request", "A postal code is 7 digits, e.g. 1000001 or 100-0001.");
    const { results } = await c.env.DB.prepare(`${RECORD_SELECT} WHERE t.zip = ? ORDER BY t.id`).bind(zip).all<RecordRow>();
    if (results.length === 0) return problem(404, "Not found", `No postal code "${zip}".`);
    return c.json({ version: c.env.POSTAL_VERSION, zip, records: results.map(toRecord) });
  });

  app.get(`${BASE}/search`, async (c) => {
    const q = c.req.query("q") ?? "";
    const { zipPrefixes, words } = searchTerms(q);
    const length = [...zipPrefixes, ...words].join("").length;
    if (length < 2) return problem(400, "Bad request", "Query parameter q needs at least 2 characters.");
    if (zipPrefixes.length + words.length > MAX_TERMS)
      return problem(400, "Bad request", `Query parameter q has at most ${MAX_TERMS} words.`);
    const rawLimit = c.req.query("limit");
    const limit = rawLimit === undefined ? DEFAULT_LIMIT : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
      return problem(400, "Bad request", `Query parameter limit is an integer from 1 to ${MAX_LIMIT}.`);

    const conditions = [
      ...zipPrefixes.map(() => "t.zip LIKE ? ESCAPE '\\'"),
      ...words.map(() => "t.search LIKE ? ESCAPE '\\'"),
    ];
    const values = [...zipPrefixes.map((z) => `${escapeLike(z)}%`), ...words.map((w) => `%${escapeLike(w)}%`), limit];
    const { results } = await c.env.DB.prepare(`${RECORD_SELECT} WHERE ${conditions.join(" AND ")} ORDER BY t.id LIMIT ?`)
      .bind(...values)
      .all<RecordRow>();
    return c.json({ version: c.env.POSTAL_VERSION, query: q, records: results.map(toRecord) });
  });

  return app;
}
