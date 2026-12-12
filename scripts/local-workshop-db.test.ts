import { describe, expect, it } from "vitest"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"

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
