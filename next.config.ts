import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * `pg` loads native bindings; bundling it breaks its own resolution during
   * the build, so it is left to Node's runtime require.
   */
  serverExternalPackages: ["pg"],
};

export default nextConfig;
