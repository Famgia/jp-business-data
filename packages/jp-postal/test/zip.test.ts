import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readFirstZipEntry } from "../src/zip.ts";

/** A one-file zip; the CRC is left 0 because the reader does not check it. */
function makeZip(name: string, content: Buffer, method: 0 | 8): Buffer {
  const data = method === 8 ? deflateRawSync(content) : content;
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  const centralOffset = local.length + nameBytes.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, nameBytes, data, central, nameBytes, end]);
}

describe("readFirstZipEntry", () => {
  const content = Buffer.from("北海道,札幌市\n".repeat(50));
  it("reads a deflated entry", () => {
    expect(Buffer.from(readFirstZipEntry(makeZip("a.csv", content, 8))).equals(content)).toBe(true);
  });
  it("reads a stored entry", () => {
    expect(Buffer.from(readFirstZipEntry(makeZip("a.csv", content, 0))).equals(content)).toBe(true);
  });
  it("rejects something that is not a zip", () => {
    expect(() => readFirstZipEntry(Buffer.from("hello world, not a zip file at all"))).toThrow();
  });
});
