import { env } from "node:process"

/** @type {import("next").NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  ...(env.COWARDS_LOCAL_SERVE === "1"
    ? { distDir: ".next/friends", images: { unoptimized: true } }
    : {}),
  ...(env.COWARDS_LOCAL_WORKSHOP === "1" ? { devIndicators: false } : {}),
  ...(env.RUN_SERVICE_E2E === "1" && env.COWARDS_LOCAL_SERVE !== "1"
    ? { distDir: ".next/service" }
    : {}),
  serverExternalPackages: ["pg"],
  transpilePackages: [
    "@cowards/persistence",
    "@cowards/replay",
    "@cowards/runtime-js",
    "@cowards/spec",
  ],
}

export default nextConfig
