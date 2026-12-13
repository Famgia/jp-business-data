import { describe, expect, it } from "vitest";
import { currencies, minorUnits } from "../src/index.ts";

describe("currencies", () => {
  it("has JPY and USD", () => {
    expect(currencies.name("JPY", "ja")).toBeTruthy();
    expect(currencies.has("USD")).toBe(true);
  });
  it("gives minor units per ISO 4217", () => {
    expect(minorUnits("JPY")).toBe(0);
    expect(minorUnits("USD")).toBe(2);
    expect(minorUnits("BHD")).toBe(3);
    expect(minorUnits("CLF")).toBe(4);
  });
  it("lists only three-letter codes", () => {
    expect(currencies.list().every((c) => /^[A-Z]{3}$/.test(c.code))).toBe(true);
  });
});
