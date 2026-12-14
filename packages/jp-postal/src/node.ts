import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { fromFile, fromOfficeFile, toFile, toOfficeFile, type OfficeFile, type PostalFile } from "./file.ts";
import { PostalIndex } from "./index.ts";
import type { OfficeData, PostalData } from "./types.ts";

/** Where `npm run build:postal` writes the data files. */
export const DEFAULT_DATA_FILE = new URL("../data/postal.json.gz", import.meta.url);
export const DEFAULT_OFFICE_FILE = new URL("../data/jigyosyo.json.gz", import.meta.url);

const readJson = (file: URL | string): unknown => JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));

function writeJson(file: URL | string, value: unknown): void {
  mkdirSync(dirname(typeof file === "string" ? file : fileURLToPath(file)), { recursive: true });
  writeFileSync(file, gzipSync(JSON.stringify(value), { level: 9 }));
}

export function readPostalData(file: URL | string = DEFAULT_DATA_FILE): PostalData {
  return fromFile(readJson(file) as PostalFile);
}

export function writePostalData(data: PostalData, file: URL | string = DEFAULT_DATA_FILE): void {
  writeJson(file, toFile(data));
}

export function readOfficeData(file: URL | string = DEFAULT_OFFICE_FILE): OfficeData {
  return fromOfficeFile(readJson(file) as OfficeFile);
}

export function writeOfficeData(data: OfficeData, file: URL | string = DEFAULT_OFFICE_FILE): void {
  writeJson(file, toOfficeFile(data));
}

/** Reads the data files and builds the index. Node only. The office file is optional: without it only addresses are found. */
export function loadPostal(file?: URL | string, officeFile: URL | string = DEFAULT_OFFICE_FILE): PostalIndex {
  let offices: OfficeData | undefined;
  try {
    offices = readOfficeData(officeFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return new PostalIndex(readPostalData(file), offices);
}

export { PostalIndex };
