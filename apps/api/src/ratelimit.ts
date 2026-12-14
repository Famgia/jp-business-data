import type { MiddlewareHandler } from "hono";
import type { Bindings } from "./env.ts";

/**
 * Every postal route except the dataset description (`/api/postal/v1`) and the downloads (R2) reads D1, so it is
 * limited: a new route is limited unless it is listed here. Fixed lists are other datasets and never match.
 */
const LIMITED = /^\/api\/postal\/v\d+\/(?!downloads(\/|$))[^/]+/;

export const RETRY_AFTER_SECONDS = 60;

export const isLimitedPath = (pathname: string): boolean => LIMITED.test(pathname);

/**
 * Per-IP limit for the routes that reach D1, using the Workers Rate Limiting binding (`POSTAL_LIMIT`).
 * It sits after the edge cache middleware, so a cache hit never gets here and is not counted.
 * Without the binding (local runs, tests) nothing is limited.
 */
export function d1RateLimit(): MiddlewareHandler<{ Bindings: Bindings }> {
  return async (c, next) => {
    const limiter = c.env.POSTAL_LIMIT;
    if (!limiter || !isLimitedPath(new URL(c.req.url).pathname)) return next();
    const key = c.req.header("CF-Connecting-IP") ?? "unknown";
    const { success } = await limiter.limit({ key });
    if (success) {
      await next();
      // Tells clients (and us) that the limit is active; draft-ietf-httpapi-ratelimit-headers form.
      c.header("RateLimit-Policy", `"ip";q=60;w=${RETRY_AFTER_SECONDS}`);
      return;
    }
    return new Response(
      JSON.stringify({
        type: "about:blank",
        title: "Too many requests",
        status: 429,
        detail: `Too many requests from your address. Try again in ${RETRY_AFTER_SECONDS} seconds.`,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/problem+json",
          "Cache-Control": "no-store",
          "Retry-After": String(RETRY_AFTER_SECONDS),
        },
      },
    );
  };
}
