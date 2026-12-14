import { Hono } from "hono";
import { type CacheStore, edgeCache } from "./cache.ts";
import { downloadRoutes } from "./downloads.ts";
import type { Bindings } from "./env.ts";
import { homeRoutes } from "./home.ts";
import { listRoutes } from "./lists.ts";
import { postalRoutes } from "./postal.ts";
import { problem } from "./problem.ts";
import { d1RateLimit } from "./ratelimit.ts";

/** `cacheStore` is for tests; in the Worker the edge cache `caches.default` is used. */
export function createApp(options: { cacheStore?: () => CacheStore | undefined } = {}): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();
  app.use("/api/*", edgeCache(options.cacheStore));
  app.use("/api/postal/*", d1RateLimit()); // after the cache: hits are not counted
  app.route("/", homeRoutes());
  app.route("/", listRoutes());
  app.route("/", postalRoutes());
  app.route("/", downloadRoutes(options.cacheStore));
  app.notFound(() => problem(404, "Not found"));
  app.onError((error) => {
    console.error(error);
    return problem(500, "Internal server error");
  });
  return app;
}
