import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * PGlite ships a WASM build of Postgres and `pg` loads native bindings.
   * Bundling either one breaks their own asset resolution during the build,
   * so both are left to Node's runtime `require`.
   */
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
};

export default nextConfig;
