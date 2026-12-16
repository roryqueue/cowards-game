import { beforeEach, afterEach, expect, it, vi } from "vitest"
import { POST } from "./route.js"
import { workshopServer } from "../../../workshop/server.js"

vi.mock("../../../workshop/server.js", () => ({
  workshopServer: { launchTest: vi.fn(async () => ({ matchCount: 4 })) },
}))

const launch = (fields: Record<string, unknown>) =>
  POST(
    new Request("http://127.0.0.1:3000/api/workshop/tests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        revisionId: "saved",
        presetId: "smoke-v1",
        opponentId: "opponent:cautious",
        ...fields,
      }),
    }),
  )

beforeEach(() => {
  vi.stubGlobal("cowardsLocalWrites", undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it("admits a roster opponent only for a local series request", async () => {
  const input = { practiceSeries: true, rematchOpponent: "backstab-hunter" }
  vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "0")
  expect((await launch(input)).status).toBe(400)
  vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
  for (const change of [
    { practiceSeries: undefined },
    { practiceSeries: false },
    { rematchOpponent: "unlisted" },
    { rematchOpponent: ["cautious"] },
    { rematchOpponent: null },
    { rematchOpponent: "" },
  ]) {
    expect((await launch({ ...input, ...change })).status).toBe(400)
  }
  expect(workshopServer.launchTest).not.toHaveBeenCalled()
  expect((await launch({ ...input, seed: "ignored" })).status).toBe(201)
  expect(workshopServer.launchTest).toHaveBeenCalledWith(
    {
      ...input,
      revisionId: "saved",
      presetId: "smoke-v1",
      opponentId: "opponent:cautious",
    },
    "user:local",
  )
})

it("ignores owner claims and blocks guest launches when the host requires an account", async () => {
  vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
  vi.stubEnv("COWARDS_REQUIRE_ACCOUNT", "1")
  expect(
    (await launch({ owner: "user:other", ownerUserId: "user:other" })).status,
  ).toBe(401)
  expect(workshopServer.launchTest).not.toHaveBeenCalled()
  vi.stubEnv("COWARDS_REQUIRE_ACCOUNT", "0")
  expect(
    (await launch({ owner: "user:other", ownerUserId: "user:other" })).status,
  ).toBe(201)
  expect(workshopServer.launchTest).toHaveBeenCalledWith(
    {
      revisionId: "saved",
      presetId: "smoke-v1",
      opponentId: "opponent:cautious",
    },
    "user:local",
  )
})

it("accepts only canonical solo starts and rejects personal opponents for the fixed series", async () => {
  vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
  const opponentId = "strategy-revision:workshop:typescript:" + "a".repeat(64)
  for (const bad of [
    { startingSide: "left" },
    { initialInitiative: "top" },
    { initialInitiative: null },
    { opponentId: "opponent:personal" },
    { opponentId: "strategy-revision:workshop:typescript:invalid" },
    { practiceSeries: true, opponentId },
    { practiceSeries: true, initialInitiative: "second" },
    { practiceSeries: true, startingSide: "top" },
  ]) {
    expect((await launch(bad)).status).toBe(400)
  }
  expect(workshopServer.launchTest).not.toHaveBeenCalled()
  const input = { opponentId, startingSide: "top", initialInitiative: "second" }
  expect((await launch(input)).status).toBe(201)
  expect(workshopServer.launchTest).toHaveBeenCalledWith(
    expect.objectContaining(input),
    "user:local",
  )
})
