import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL ?? "pglite://./.pglite";
const isPglite = url.startsWith("pglite:");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // PGlite needs the explicit driver; plain Postgres is inferred from dialect.
  ...(isPglite
    ? {
        driver: "pglite" as const,
        dbCredentials: { url: url.replace(/^pglite:\/\//, "") },
      }
    : { dbCredentials: { url } }),
  verbose: true,
  strict: false,
});
