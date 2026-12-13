import { countries } from "@jp-business-data/countries";
import { currencies, minorUnits } from "@jp-business-data/currencies";
import { languages } from "@jp-business-data/languages";
import { prefectures } from "@jp-business-data/prefectures";
import type { ListApi, StandardItem } from "@jp-business-data/standard-list";
import { Hono } from "hono";
import type { Bindings } from "./env.ts";
import { problem } from "./problem.ts";

/** The small fixed lists live in the Worker bundle: no D1 or R2 read. */
export function listRoutes(): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();
  mount(app, "countries", countries);
  mount(app, "currencies", currencies, (item) => ({ ...item, minorUnits: minorUnits(item.code) }));
  mount(app, "languages", languages);
  mount(app, "prefectures", prefectures);
  return app;
}

function mount(
  app: Hono<{ Bindings: Bindings }>,
  dataset: string,
  api: ListApi,
  shape: (item: StandardItem) => object = (item) => item,
): void {
  const base = `/api/${dataset}/v1`;
  app.get(base, (c) =>
    c.json({
      dataset,
      version: api.version,
      standard: api.standard,
      source: api.source,
      licence: api.licence,
      count: api.list().length,
      links: { items: `${base}/items`, downloads: `${base}/downloads` },
    }),
  );
  app.get(`${base}/items`, (c) => c.json({ version: api.version, items: api.list().map(shape) }));
  app.get(`${base}/items/:code`, (c) => {
    const item = api.get(c.req.param("code"));
    return item ? c.json(shape(item)) : problem(404, "Not found", `No ${dataset} item with code "${c.req.param("code")}".`);
  });
}
