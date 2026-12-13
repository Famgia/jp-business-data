import { describe, expect, it } from "vitest";
import { createListApi, pickLocale, type StandardList } from "../src/index.ts";

const data: StandardList = {
  key: "demo",
  version: "v1",
  standard: "demo",
  source: "demo",
  licence: "demo",
  items: [
    { code: "JP", label: { ja: "日本", vi: "Nhật Bản", en: "Japan" } },
    { code: "zh-Hans", label: { ja: "中国語(簡体)", vi: "Tiếng Trung", en: "Chinese (Simplified)" } },
  ],
};

describe("createListApi", () => {
  const api = createListApi(data);
  it("gets items case-insensitively", () => {
    expect(api.get("jp")?.code).toBe("JP");
    expect(api.get("ZH-hans")?.code).toBe("zh-Hans");
    expect(api.get("XX")).toBeUndefined();
    expect(api.has("JP")).toBe(true);
  });
  it("gives names by locale with an English fallback", () => {
    expect(api.name("JP", "ja")).toBe("日本");
    expect(api.name("JP", "vi-VN")).toBe("Nhật Bản");
    expect(api.name("JP", "fr")).toBe("Japan");
    expect(api.name("JP")).toBe("Japan");
    expect(api.name("XX", "ja")).toBeUndefined();
  });
  it("lists in order", () => {
    expect(api.list().map((i) => i.code)).toEqual(["JP", "zh-Hans"]);
  });
});

describe("pickLocale", () => {
  it("reduces a tag to a supported locale", () => {
    expect(pickLocale("ja-JP")).toBe("ja");
    expect(pickLocale("EN-us")).toBe("en");
    expect(pickLocale(undefined)).toBe("en");
  });
});
