// Small structural types for the parts of the Cloudflare bindings we use. The real D1Database and R2Bucket
// satisfy them, and tests can fake them without extra packages.

export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface D1Like {
  prepare(sql: string): D1StatementLike;
}

export interface R2ObjectLike {
  key: string;
  size: number;
  httpEtag: string;
  uploaded: Date;
}
export interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream;
}
export interface R2Like {
  list(options: { prefix: string }): Promise<{ objects: R2ObjectLike[] }>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

export interface Bindings {
  DB: D1Like;
  DOWNLOADS: R2Like;
  /** Postal data version in D1, "YYYY-MM". */
  POSTAL_VERSION: string;
}
