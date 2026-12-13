import { describe, expect, it } from "vitest";
import { countries } from "../src/index.ts";

describe("countries", () => {
  it("has Japan in three languages", () => {
    expect(countries.get("JP")?.label).toEqual({ ja: "日本", vi: "Nhật Bản", en: "Japan" });
  });
  it("keeps only two-letter codes", () => {
    expect(countries.list().every((c) => /^[A-Z]{2}$/.test(c.code))).toBe(true);
    expect(countries.list().length).toBeGreaterThan(240);
  });
  it("leaves out codes that are not in ISO 3166-1", () => {
    expect(countries.has("EU")).toBe(false);
    expect(countries.has("ZZ")).toBe(false);
  });
  it("says where the data comes from", () => {
    expect(countries.standard).toBe("ISO 3166-1 alpha-2");
    expect(countries.version).toMatch(/^cldr-/);
  });
});
