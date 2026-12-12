import { fileURLToPath } from "node:url"
import { configDefaults, defineConfig } from "vitest/config"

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
    // These correction generations authenticate source bytes at their own
    // immutable commits. Run them from those checkouts; later additive
    // successors must not make the ordinary current-tree suite reinterpret
    // their historical source manifests.
    exclude: [
      ...configDefaults.exclude,
      "scripts/check-v1-38-phase-262-review-fix-correction-v2.test.ts",
      "scripts/check-v1-38-phase-262-review-fix-correction-v3.test.ts",
    ],
  },
})
