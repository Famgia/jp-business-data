import { describe, expect, it } from "vitest";
import { languages } from "../src/index.ts";

describe("languages", () => {
  it("has ja, vi, en and both written forms of Chinese", () => {
    for (const code of ["ja", "vi", "en", "zh-Hans", "zh-Hant"]) expect(languages.has(code)).toBe(true);
  });
  it("names Japanese in Vietnamese", () => {
    expect(languages.name("ja", "vi")).toBeTruthy();
    expect(languages.get("ja")?.label.en).toBe("Japanese");
  });
});
