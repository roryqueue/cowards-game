import { describe, expect, it } from "vitest"
import { mkdtempSync, chmodSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { workshopPassword } from "./workshop-credentials.js"
import {
  checkWorkshopDatabase,
  localWorkshopEnabled,
} from "@cowards/persistence/local-workshop"

describe("local Workshop database scope", () => {
  it.each([
    "postgresql://localhost/cowards_workshop",
    "postgres://cowards@127.0.0.1:55432/cowards_workshop_test",
  ])("accepts %s", (url) => {
    expect(checkWorkshopDatabase(url).pathname).toMatch(/^\/cowards_workshop/)
  })
  it.each([
    "postgresql://localhost/cowards_game",
    "postgres://remote/cowards_workshop",
    "postgres://localhost/cowards_workshop?host=remote",
    "postgres://localhost/cowards_workshop#extra",
    "http://localhost/cowards_workshop",
  ])("rejects %s before connecting", (url) => {
    expect(() => checkWorkshopDatabase(url)).toThrow()
  })
})

it("keeps a stable credential per installation and rejects unsafe permissions", () => {
  const dir = mkdtempSync(join(tmpdir(), "cg-password-"))
  try {
    const one = workshopPassword(dir, "one", true)
    expect(one).toMatch(/^[0-9a-f]{64}$/)
    expect(workshopPassword(dir, "one", true)).toBe(one)
    expect(workshopPassword(dir, "two", true)).not.toBe(one)
    const file = join(dir, "one.password")
    expect(statSync(file).mode & 0o077).toBe(0)
    chmodSync(file, 0o644)
    expect(() => workshopPassword(dir, "one")).toThrow()
    expect(() => workshopPassword(dir, "../outside", true)).toThrow()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
it("keeps compiled builds closed unless the account-only loopback launcher is configured", () => {
  const env = {
    NODE_ENV: "production",
    COWARDS_LOCAL_WORKSHOP: "1",
    COWARDS_LOCAL_SERVE: "1",
    COWARDS_REQUIRE_ACCOUNT: "1",
    COWARDS_GO_AUTH_SESSION: "1",
    COWARDS_GO_BACKEND_INTERNAL_TOKEN: "a".repeat(64),
    COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN: "b".repeat(64),
    COWARDS_GO_BACKEND_URL: "http://127.0.0.1:8088",
    COWARDS_RUNTIME_SERVICE_URL: "http://127.0.0.1:3108",
    DATABASE_URL: "postgresql://localhost/cowards_workshop_test",
  }
  expect(localWorkshopEnabled(env)).toBe(true)
  for (const change of [
    { COWARDS_LOCAL_SERVE: "" },
    { COWARDS_REQUIRE_ACCOUNT: "0" },
    { COWARDS_GO_BACKEND_URL: "https://example.org" },
    { COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN: "" },
    { DATABASE_URL: "postgresql://localhost/cowards_game" },
  ])
    expect(() => localWorkshopEnabled({ ...env, ...change })).toThrow()
})
