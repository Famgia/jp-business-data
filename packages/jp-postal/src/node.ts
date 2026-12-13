import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { fromFile, toFile, type PostalFile } from "./file.ts";
import { PostalIndex } from "./index.ts";
import type { PostalData } from "./types.ts";

/** Where `npm run build` writes the data file. */
export const DEFAULT_DATA_FILE = new URL("../data/postal.json.gz", import.meta.url);

export function readPostalData(file: URL | string = DEFAULT_DATA_FILE): PostalData {
  return fromFile(JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as PostalFile);
}

export function writePostalData(data: PostalData, file: URL | string = DEFAULT_DATA_FILE): void {
  mkdirSync(dirname(typeof file === "string" ? file : fileURLToPath(file)), { recursive: true });
  writeFileSync(file, gzipSync(JSON.stringify(toFile(data)), { level: 9 }));
}

/** Reads the data file and builds the index. Node only. */
export function loadPostal(file?: URL | string): PostalIndex {
  return new PostalIndex(readPostalData(file));
}

export { PostalIndex };
