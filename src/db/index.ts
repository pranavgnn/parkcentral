import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Two drivers, one schema.
 *
 *   DATABASE_URL=postgresql://…   → real Postgres (docker compose / NeonDB)
 *   DATABASE_URL=pglite://./.pglite → embedded Postgres (WASM), no Docker needed
 *
 * PGlite is the zero-setup path for demos on a machine without a working
 * Docker engine. It is genuine Postgres, so `FILTER`, partial unique indexes
 * and `FOR UPDATE SKIP LOCKED` all behave the same — but it is single-writer,
 * so stop `next dev` before running the seed.
 */
const url = process.env.DATABASE_URL ?? "pglite://./.pglite";
export const isPglite = url.startsWith("pglite:");

/** Path on disk for the embedded database. */
export const pgliteDir = url.replace(/^pglite:\/\//, "") || "./.pglite";

/**
 * Both drivers expose the same query builder. We surface the node-postgres
 * flavour as the public type — a union of the two collapses the overloads on
 * `delete()` and friends and makes every call site fail to type-check.
 */
type Db = ReturnType<typeof drizzlePg<typeof schema>>;

const globalForDb = globalThis as unknown as { db?: Db; pool?: Pool };

function create(): Db {
  if (isPglite) {
    return drizzlePglite({
      connection: { dataDir: pgliteDir },
      schema,
    }) as unknown as Db;
  }
  const pool =
    globalForDb.pool ??
    new Pool({
      connectionString: url,
      // Neon requires TLS; the local docker instance does not.
      ssl: url.includes("neon.tech") ? { rejectUnauthorized: false } : undefined,
    });
  globalForDb.pool = pool;
  return drizzlePg(pool, { schema });
}

function instance(): Db {
  // Reused across hot reloads so dev does not leak connections (or, for
  // PGlite, fight itself over the single-writer lock).
  globalForDb.db ??= create();
  return globalForDb.db;
}

/**
 * Lazy on purpose. `next build` fans out across a worker per route, and each
 * one imports this module — eagerly booting a WASM Postgres in every worker
 * exhausts memory before a single query runs. The proxy defers creation to the
 * first property access, which only happens inside a request.
 */
export const db: Db = new Proxy({} as Db, {
  get: (_t, prop, receiver) => Reflect.get(instance(), prop, receiver),
  has: (_t, prop) => Reflect.has(instance(), prop),
});

/** Releases the underlying handle — used by scripts, not by the server. */
export async function closeDb() {
  await globalForDb.pool?.end();
}
