/**
 * Turns packages/jp-postal/data/postal.json.gz into SQL files for D1:
 *
 *   node scripts/export-postal-sql.ts [outDir]        (default: apps/api/.generated/postal)
 *
 * Load them in order (see README):
 *   for f in .generated/postal/*.sql; do wrangler d1 execute jp-business-data --remote --file "$f"; done
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readOfficeData, readPostalData } from "@jp-business-data/jp-postal/node";
import { buildPostalSql, groupIntoFiles } from "../src/postal-sql.ts";

const out = process.argv[2] ?? new URL("../.generated/postal", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const data = readPostalData();
const offices = readOfficeData();
const files = groupIntoFiles(buildPostalSql(data, offices));
files.forEach((sql, i) => writeFileSync(join(out, `${String(i + 1).padStart(3, "0")}.sql`), sql));
console.log(`postal ${data.version}, ${offices.offices.length} offices: ${files.length} SQL files in ${out}`);
