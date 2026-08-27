import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * One Postgres connection pool for the whole app.
 *
 *   local  → docker compose up -d db   (postgresql://…@localhost:5433/…)
 *   deploy → any managed Postgres; NeonDB on Vercel is the intended target.
 */
const globalForDb = globalThis as unknown as { pool?: Pool; db?: Db };

type Db = ReturnType<typeof drizzle<typeof schema>>;

/** Managed providers terminate TLS; a local docker instance does not. */
function needsSsl(url: string) {
  if (/sslmode=disable/.test(url)) return false;
  return /neon\.tech|supabase|amazonaws|render\.com|sslmode=require/.test(url);
}

function create(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const pool =
    globalForDb.pool ??
    new Pool({
      connectionString: url,
      ssl: needsSsl(url) ? { rejectUnauthorized: false } : undefined,
      // Serverless functions are short-lived and numerous; a small ceiling
      // keeps a burst of cold starts from exhausting the database's slots.
      max: process.env.VERCEL ? 1 : 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  globalForDb.pool = pool;
  return drizzle(pool, { schema });
}

function instance(): Db {
  // Reused across hot reloads so dev does not leak connections.
  globalForDb.db ??= create();
  return globalForDb.db;
}

/**
 * Lazy on purpose. `next build` fans out across a worker per route and each
 * imports this module; connecting eagerly would open pools during the build
 * (and fail outright when DATABASE_URL is absent at build time, as it is on a
 * fresh Vercel project). The proxy defers everything to the first query.
 */
export const db: Db = new Proxy({} as Db, {
  get: (_t, prop, receiver) => Reflect.get(instance(), prop, receiver),
  has: (_t, prop) => Reflect.has(instance(), prop),
});

/** Releases the pool — used by scripts, not by the server. */
export async function closeDb() {
  await globalForDb.pool?.end();
  globalForDb.pool = undefined;
  globalForDb.db = undefined;
}
