/**
 * Builds data/postal.json.gz (addresses, from Japan Post's utf_ken_all) and data/jigyosyo.json.gz
 * (事業所の個別郵便番号, from jigyosyo.zip).
 *
 *   node scripts/build.ts                           download both zips, versions from the Last-Modified headers
 *   node scripts/build.ts --input <zip or csv>      address file from disk (the office file is then skipped
 *                                                   unless --office-input is given too)
 *   node scripts/build.ts --office-input <zip/csv>  office file from disk (CP932 or UTF-8; a .zip is unpacked)
 *   node scripts/build.ts --only address|office    build just one of the two
 *   node scripts/build.ts --version 2026-11         set the version (YYYY-MM) of what is built
 *
 * The raw files are never written into the repository. Version, when not given: the Last-Modified header
 * of the download (UTC month), or for a local file its modification time.
 */
import { readFileSync, statSync } from "node:fs";
import { parseJigyosyo } from "../src/offices.ts";
import { parseUtfKenAll } from "../src/parse.ts";
import { writeOfficeData, writePostalData } from "../src/node.ts";
import { readFirstZipEntry } from "../src/zip.ts";

const URL_ADDRESS = "https://www.post.japanpost.jp/service/search/zipcode/download/utf/zip/utf_ken_all.zip";
const URL_OFFICE = "https://www.post.japanpost.jp/service/search/zipcode/download/office/zip/jigyosyo.zip";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const month = (date: Date): string => date.toISOString().slice(0, 7);

/** The bytes of a local file or a download, and its date (Last-Modified or modification time). */
async function fetchInput(path: string | undefined, url: string): Promise<{ bytes: Uint8Array; modified: Date | undefined }> {
  if (path) return { bytes: readFileSync(path), modified: statSync(path).mtime };
  const response = await fetch(url);
  if (!response.ok) throw new Error(`download failed: ${response.status} ${url}`);
  const header = response.headers.get("last-modified");
  return { bytes: new Uint8Array(await response.arrayBuffer()), modified: header ? new Date(header) : undefined };
}

function versionOf(modified: Date | undefined): string {
  const version = arg("version") ?? (modified ? month(modified) : undefined);
  if (!version || !/^\d{4}-\d{2}$/.test(version)) throw new Error("cannot tell the version; pass --version YYYY-MM");
  return version;
}

const unzip = (bytes: Uint8Array): Uint8Array => (bytes[0] === 0x50 && bytes[1] === 0x4b ? readFirstZipEntry(bytes) : bytes); // "PK"

/** The office file is CP932 (Shift_JIS) at Japan Post; a copy already converted to UTF-8 works too. */
function decodeOffice(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

async function main(): Promise<void> {
  const only = arg("only");
  if (only !== undefined && only !== "address" && only !== "office") throw new Error("--only is address or office");
  const input = arg("input");
  const officeInput = arg("office-input");
  const wantAddress = only !== "office";
  const wantOffice = only === "office" || (only === undefined && (input === undefined || officeInput !== undefined));

  if (wantAddress) {
    const { bytes, modified } = await fetchInput(input, URL_ADDRESS);
    const version = versionOf(modified);
    const data = parseUtfKenAll(new TextDecoder("utf-8").decode(unzip(bytes)), version);
    writePostalData(data);
    const kinds = new Map<string, number>();
    for (const t of data.towns) kinds.set(t.kind, (kinds.get(t.kind) ?? 0) + 1);
    console.log(
      `postal ${version}: ${data.prefectures.length} prefectures, ${data.cities.length} cities, ${data.towns.length} rows`,
      Object.fromEntries(kinds),
      `island rows: ${data.towns.filter((t) => t.island).length}`,
    );
  }
  if (wantOffice) {
    const { bytes, modified } = await fetchInput(officeInput, URL_OFFICE);
    const version = versionOf(modified);
    const data = parseJigyosyo(decodeOffice(unzip(bytes)), version);
    writeOfficeData(data);
    console.log(`jigyosyo ${version}: ${data.offices.length} offices`);
  }
}

await main();
