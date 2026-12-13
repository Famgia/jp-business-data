import { inflateRawSync } from "node:zlib";

/**
 * Returns the bytes of the first file in a .zip (enough for utf_ken_all.zip, which holds one file).
 * Reads the central directory; supports "stored" and "deflate"; no ZIP64, no encryption.
 */
export function readFirstZipEntry(zip: Uint8Array): Uint8Array {
  const buf = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65535; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip file (no end-of-central-directory record)");
  const entries = buf.readUInt16LE(eocd + 10);
  if (entries < 1) throw new Error("the zip file is empty");
  const central = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(central) !== 0x02014b50) throw new Error("bad central directory");
  const method = buf.readUInt16LE(central + 10);
  const compressedSize = buf.readUInt32LE(central + 20);
  const localOffset = buf.readUInt32LE(central + 42);
  if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("bad local file header");
  const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
  const data = buf.subarray(start, start + compressedSize);
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error(`unsupported zip compression method ${method}`);
}
