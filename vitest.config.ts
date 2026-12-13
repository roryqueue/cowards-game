import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // Keep concurrent compiler and subprocess tests within local CPU capacity.
    maxWorkers: 1,
    setupFiles: [
      fileURLToPath(
        new URL(
          "./packages/replay/src/test/historical-objects.ts",
          import.meta.url,
        ),
      ),
    ],
    include: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
  },
})
