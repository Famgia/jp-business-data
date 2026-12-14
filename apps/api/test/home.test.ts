import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";

const app = createApp({ cacheStore: () => undefined });

describe("the guide page at /", () => {
  it("is Japanese HTML with the API paths, cacheable, and loads nothing from other hosts", async () => {
    const response = await app.request("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toContain("max-age=3600");
    const html = await response.text();
    expect(html).toContain('<html lang="ja">');
    expect(html).toContain("/api/postal/v1/codes/");
    expect(html).not.toMatch(/<(script|link|img)[^>]+(src|href)="https?:/);
  });

  it("leaves the API paths to the API", async () => {
    expect((await app.request("/api/countries/v1/items/JP")).headers.get("Content-Type")).toContain("application/json");
  });
});
