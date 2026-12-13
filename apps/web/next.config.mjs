import { env } from "node:process"

/** @type {import("next").NextConfig} */
const nextConfig = {
  ...(env.COWARDS_LOCAL_WORKSHOP === "1" ? { devIndicators: false } : {}),
  ...(env.RUN_SERVICE_E2E === "1" ? { distDir: ".next/service" } : {}),
  serverExternalPackages: ["pg"],
  transpilePackages: [
    "@cowards/persistence",
    "@cowards/replay",
    "@cowards/runtime-js",
    "@cowards/spec",
  ],
}

export default nextConfig
