import { defineConfig } from "@playwright/test"

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000"
const webServerPort = new URL(baseURL).port || "3000"

export default defineConfig({
  testDir: "./apps/web/e2e",
  snapshotPathTemplate:
    "{testDir}/{testFilePath}-snapshots/{arg}-{projectName}{ext}",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  webServer:
    process.env.COWARDS_LOCAL_SERVE === "1"
      ? undefined
      : {
          command: `pnpm --dir apps/web exec next dev --port ${webServerPort} ${process.env.COWARDS_LOCAL_WORKSHOP === "1" ? "--hostname 127.0.0.1" : ""}`,
          url: baseURL,
          reuseExistingServer:
            !process.env.CI && process.env.COWARDS_LOCAL_WORKSHOP !== "1",
          timeout: 120_000,
          env: {
            PLAYWRIGHT_TEST: "1",
            ...(process.env.COWARDS_RUNTIME_SERVICE_URL
              ? {
                  COWARDS_RUNTIME_SERVICE_URL:
                    process.env.COWARDS_RUNTIME_SERVICE_URL,
                }
              : {}),
            ...(process.env.COWARDS_GO_BACKEND_URL
              ? { COWARDS_GO_BACKEND_URL: process.env.COWARDS_GO_BACKEND_URL }
              : {}),
            ...(process.env.COWARDS_GO_ACCOUNT_REVISIONS
              ? {
                  COWARDS_GO_ACCOUNT_REVISIONS:
                    process.env.COWARDS_GO_ACCOUNT_REVISIONS,
                }
              : {}),
            ...(process.env.COWARDS_GO_PUBLIC_READS
              ? { COWARDS_GO_PUBLIC_READS: process.env.COWARDS_GO_PUBLIC_READS }
              : {}),
            ...(process.env.COWARDS_PROVIDER_VALIDATION_SECRET
              ? {
                  COWARDS_PROVIDER_VALIDATION_SECRET:
                    process.env.COWARDS_PROVIDER_VALIDATION_SECRET,
                }
              : {}),
            ...(process.env.COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID
              ? {
                  COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID:
                    process.env.COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID,
                }
              : {}),
            ...(process.env.DATABASE_URL
              ? { DATABASE_URL: process.env.DATABASE_URL }
              : {}),
            ...(process.env.REDIS_URL
              ? { REDIS_URL: process.env.REDIS_URL }
              : {}),
            ...(process.env.COWARDS_V1_37_BROWSER_PROOF_HANDOFF_PATH
              ? {
                  COWARDS_V1_37_BROWSER_PROOF_HANDOFF_PATH:
                    process.env.COWARDS_V1_37_BROWSER_PROOF_HANDOFF_PATH,
                }
              : {}),
            ...(process.env.COWARDS_V1_37_BROWSER_PROOF_OBSERVATIONS_PATH
              ? {
                  COWARDS_V1_37_BROWSER_PROOF_OBSERVATIONS_PATH:
                    process.env.COWARDS_V1_37_BROWSER_PROOF_OBSERVATIONS_PATH,
                }
              : {}),
          },
        },
  projects: [
    {
      name: "desktop",
      use: {
        browserName: "chromium",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "tablet",
      use: {
        browserName: "chromium",
        viewport: { width: 900, height: 1100 },
      },
    },
    {
      name: "mobile",
      use: {
        browserName: "chromium",
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
      },
    },
  ],
})
