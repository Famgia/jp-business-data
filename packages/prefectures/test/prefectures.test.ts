import { describe, expect, it } from "vitest";
import { prefectures } from "../src/index.ts";

describe("prefectures", () => {
  it("has the 47 JIS X 0401 codes 01..47", () => {
    expect(prefectures.list().map((p) => p.code)).toEqual(Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, "0")));
  });
  it("names Tokyo", () => {
    expect(prefectures.name("13", "ja")).toBe("東京都");
    expect(prefectures.name("13", "en")).toBe("Tokyo");
  });
});
