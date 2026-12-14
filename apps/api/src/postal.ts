import {
  flagsFromBits,
  groupBuildings,
  normalizeZip,
  searchTerms,
  updateFromCode,
  type PostalCondition,
  type PostalFloor,
  type PostalKind,
} from "@jp-business-data/jp-postal";
import { Hono } from "hono";
import type { Bindings } from "./env.ts";
import { problem } from "./problem.ts";

const BASE = "/api/postal/v1";
const MAX_TERMS = 8; // each term is one bound parameter; D1 allows 100 per query
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

interface TownRow {
  zip: string;
  kind: PostalKind;
  town: string;
  town_kana: string;
  note: string;
  raw_kanji: string;
  raw_kana: string;
  building: string;
  building_kana: string;
  floor: string | null;
  conditions: string;
  flags: number;
  upd: number;
  island: number;
}

interface RecordRow extends TownRow {
  city_code: string;
  city_name: string;
  city_kana: string;
  pref_code: string;
  pref_name: string;
  pref_kana: string;
}

interface OfficeRow {
  zip: string;
  city_code: string;
  prefecture: string;
  city: string;
  town: string;
  street: string;
  box: string;
  name: string;
  name_kana: string;
  type: "company" | "po_box";
  handling_office: string;
  multiple: number;
  change_code: number;
}

const TOWN_COLUMNS = `t.zip, t.kind, t.name AS town, t.kana AS town_kana, t.note, t.raw_kanji, t.raw_kana,
  t.building, t.building_kana, t.floor, t.conditions, t.flags, t.upd, t.island`;

const RECORD_SELECT = `SELECT ${TOWN_COLUMNS},
  c.code AS city_code, c.name AS city_name, c.kana AS city_kana,
  p.code AS pref_code, p.name AS pref_name, p.kana AS pref_kana
FROM towns t JOIN cities c ON c.code = t.city_code JOIN prefectures p ON p.code = c.pref_code`;

const OFFICE_SELECT = `SELECT o.zip, o.city_code, o.prefecture, o.city, o.town, o.street, o.box, o.name, o.name_kana,
  o.type, o.handling_office, o.multiple, o.change_code
FROM offices o`;

/** `floor` is stored as text: a number, or `basement_unknown`. */
const floorOf = (floor: string | null): PostalFloor | null => (floor === null ? null : floor === "basement_unknown" ? floor : Number(floor));

/** The fields every town row has, in the response. */
const toTown = (row: TownRow) => ({
  zip: row.zip,
  kind: row.kind,
  town: row.town,
  townKana: row.town_kana,
  note: row.note,
  raw: { kanji: row.raw_kanji, kana: row.raw_kana },
  building: row.building,
  buildingKana: row.building_kana,
  floor: floorOf(row.floor),
  conditions: JSON.parse(row.conditions) as PostalCondition[],
  flags: flagsFromBits(row.flags),
  update: updateFromCode(row.upd),
  island: row.island === 1,
});

/** An address record. `source` tells it apart from an office record. */
const toRecord = (row: RecordRow) => ({
  source: "address" as const,
  ...toTown(row),
  prefecture: { code: row.pref_code, name: row.pref_name, kana: row.pref_kana },
  city: { code: row.city_code, name: row.city_name, kana: row.city_kana },
});

const toOfficeRecord = (row: OfficeRow) => ({
  source: "office" as const,
  zip: row.zip,
  prefecture: { code: row.city_code.slice(0, 2), name: row.prefecture },
  city: { code: row.city_code, name: row.city },
  town: row.town,
  street: row.street,
  box: row.box,
  name: row.name,
  nameKana: row.name_kana,
  type: row.type,
  handlingOffice: row.handling_office,
  multiple: row.multiple,
  change: row.change_code,
});

/** `%`, `_` and `\` are special in LIKE; we use `\` as the escape character. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

export function postalRoutes(): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get(BASE, (c) =>
    c.json({
      dataset: "postal",
      version: c.env.POSTAL_VERSION,
      source: "Japan Post utf_ken_all.csv and jigyosyo.csv (事業所の個別郵便番号)",
      licence: "Japan Post claims no copyright on the postal code data and allows free distribution",
      links: {
        prefectures: `${BASE}/prefectures`,
        codes: `${BASE}/codes/{code}`,
        search: `${BASE}/search?q={text}`,
        buildings: `${BASE}/cities/{city}/buildings`,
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
    const { results } = await c.env.DB.prepare(`SELECT ${TOWN_COLUMNS} FROM towns t WHERE t.city_code = ? ORDER BY t.id`)
      .bind(city)
      .all<TownRow>();
    if (results.length === 0) return problem(404, "Not found", `No city with code "${city}".`);
    return c.json({ version: c.env.POSTAL_VERSION, cityCode: city, towns: results.map(toTown) });
  });

  // the buildings of a city that have a postal code per floor, each with its floors
  app.get(`${BASE}/cities/:city/buildings`, async (c) => {
    const city = c.req.param("city");
    if (!/^\d{5}$/.test(city)) return problem(400, "Bad request", "The city code is 5 digits, e.g. 13101.");
    const known = await c.env.DB.prepare("SELECT code FROM cities WHERE code = ?").bind(city).first();
    if (!known) return problem(404, "Not found", `No city with code "${city}".`);
    const { results } = await c.env.DB.prepare(
      "SELECT zip, city_code, kind, name, kana, building, building_kana, floor FROM towns WHERE city_code = ? AND kind IN ('building', 'building_floor') ORDER BY id",
    )
      .bind(city)
      .all<{ zip: string; city_code: string; kind: PostalKind; name: string; kana: string; building: string; building_kana: string; floor: string | null }>();
    const buildings = groupBuildings(
      results.map((r) => ({
        zip: r.zip,
        cityCode: r.city_code,
        kind: r.kind,
        name: r.name,
        kana: r.kana,
        building: r.building,
        buildingKana: r.building_kana,
        floor: floorOf(r.floor),
      })),
    ).map(({ cityCode: _cityCode, ...building }) => building);
    return c.json({ version: c.env.POSTAL_VERSION, cityCode: city, buildings });
  });

  app.get(`${BASE}/codes/:code`, async (c) => {
    const raw = c.req.param("code");
    const zip = normalizeZip(raw);
    if (!zip) return problem(400, "Bad request", "A postal code is 7 digits, e.g. 1000001 or 100-0001.");
    const towns = await c.env.DB.prepare(`${RECORD_SELECT} WHERE t.zip = ? ORDER BY t.id`).bind(zip).all<RecordRow>();
    const offices = await c.env.DB.prepare(`${OFFICE_SELECT} WHERE o.zip = ? ORDER BY o.id`).bind(zip).all<OfficeRow>();
    if (towns.results.length === 0 && offices.results.length === 0) return problem(404, "Not found", `No postal code "${zip}".`);
    return c.json({
      version: c.env.POSTAL_VERSION,
      zip,
      records: [...towns.results.map(toRecord), ...offices.results.map(toOfficeRecord)],
    });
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

    const where = (alias: string): { sql: string; values: string[] } => ({
      sql: [
        ...zipPrefixes.map(() => `${alias}.zip LIKE ? ESCAPE '\\'`),
        ...words.map(() => `${alias}.search LIKE ? ESCAPE '\\'`),
      ].join(" AND "),
      values: [...zipPrefixes.map((z) => `${escapeLike(z)}%`), ...words.map((w) => `%${escapeLike(w)}%`)],
    });
    // addresses first; offices only when there is room left
    const towns = where("t");
    const found = await c.env.DB.prepare(`${RECORD_SELECT} WHERE ${towns.sql} ORDER BY t.id LIMIT ?`)
      .bind(...towns.values, limit)
      .all<RecordRow>();
    const records: (ReturnType<typeof toRecord> | ReturnType<typeof toOfficeRecord>)[] = found.results.map(toRecord);
    if (records.length < limit) {
      const offices = where("o");
      const more = await c.env.DB.prepare(`${OFFICE_SELECT} WHERE ${offices.sql} ORDER BY o.id LIMIT ?`)
        .bind(...offices.values, limit - records.length)
        .all<OfficeRow>();
      records.push(...more.results.map(toOfficeRecord));
    }
    return c.json({ version: c.env.POSTAL_VERSION, query: q, records });
  });

  return app;
}
