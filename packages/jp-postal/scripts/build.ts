/**
 * Builds data/postal.json.gz from Japan Post's utf_ken_all.
 *
 *   node scripts/build.ts                         download utf_ken_all.zip, version from the Last-Modified header
 *   node scripts/build.ts --input <zip or csv>   use a local file (a .zip is unpacked)
 *   node scripts/build.ts --version 2026-11      set the version (YYYY-MM) yourself
 *
 * The raw file is never written into the repository. Version, when not given: the Last-Modified header
 * of the download (UTC month), or for a local file its modification time.
 */
import { readFileSync, statSync } from "node:fs";
import { parseUtfKenAll } from "../src/parse.ts";
import { writePostalData } from "../src/node.ts";
import { readFirstZipEntry } from "../src/zip.ts";

const URL_ZIP = "https://www.post.japanpost.jp/service/search/zipcode/download/utf/zip/utf_ken_all.zip";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const month = (date: Date): string => date.toISOString().slice(0, 7);

async function main(): Promise<void> {
  const input = arg("input");
  let bytes: Uint8Array;
  let modified: Date | undefined;
  if (input) {
    bytes = readFileSync(input);
    modified = statSync(input).mtime;
  } else {
    const response = await fetch(URL_ZIP);
    if (!response.ok) throw new Error(`download failed: ${response.status}`);
    bytes = new Uint8Array(await response.arrayBuffer());
    const header = response.headers.get("last-modified");
    modified = header ? new Date(header) : undefined;
  }
  const version = arg("version") ?? (modified ? month(modified) : undefined);
  if (!version || !/^\d{4}-\d{2}$/.test(version)) throw new Error("cannot tell the version; pass --version YYYY-MM");

  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  const csv = new TextDecoder("utf-8").decode(isZip ? readFirstZipEntry(bytes) : bytes);
  const data = parseUtfKenAll(csv, version);
  writePostalData(data);
  console.log(
    `postal ${version}: ${data.prefectures.length} prefectures, ${data.cities.length} cities, ${data.towns.length} rows`,
  );
}

await main();
