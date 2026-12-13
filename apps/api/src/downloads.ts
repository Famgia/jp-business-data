import { Hono } from "hono";
import { etagMatches } from "./cache.ts";
import { isDataset } from "./datasets.ts";
import type { Bindings } from "./env.ts";
import { problem } from "./problem.ts";

const TYPES: Record<string, string> = {
  json: "application/json",
  csv: "text/csv; charset=utf-8",
  gz: "application/gzip",
  zip: "application/zip",
};

/**
 * Full downloads live in R2 under `<dataset>/<file>`. The bucket is private; files are served through
 * the Worker so they sit under the same domain and versioned paths as the rest of the API.
 */
export function downloadRoutes(): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get("/api/:dataset/v1/downloads", async (c) => {
    const dataset = c.req.param("dataset");
    if (!isDataset(dataset)) return problem(404, "Not found", `No dataset "${dataset}".`);
    const { objects } = await c.env.DOWNLOADS.list({ prefix: `${dataset}/` });
    const files = objects.map((object) => {
      const name = object.key.slice(dataset.length + 1);
      return {
        name,
        size: object.size,
        uploaded: object.uploaded.toISOString(),
        url: `/api/${dataset}/v1/downloads/${name}`,
      };
    });
    return c.json({ dataset, files });
  });

  app.get("/api/:dataset/v1/downloads/:file", async (c) => {
    const dataset = c.req.param("dataset");
    const file = c.req.param("file");
    if (!isDataset(dataset) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file)) return problem(404, "Not found");
    const object = await c.env.DOWNLOADS.get(`${dataset}/${file}`);
    if (!object) return problem(404, "Not found", `No file "${file}" in ${dataset}.`);
    const headers = new Headers({
      "Content-Type": TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "public, max-age=86400",
      ETag: object.httpEtag,
    });
    if (etagMatches(c.req.header("If-None-Match"), object.httpEtag)) {
      await object.body.cancel();
      return new Response(null, { status: 304, headers });
    }
    headers.set("Content-Length", String(object.size));
    return new Response(object.body, { headers });
  });

  return app;
}
