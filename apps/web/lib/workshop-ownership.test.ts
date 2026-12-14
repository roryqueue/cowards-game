import { describe, expect, it, vi } from "vitest"
import {
  readPracticeChronicle,
  readRecentSolo,
  readPracticeSeriesHistory,
  workshopOwner,
} from "./local-workshop.js"

const { session, user } = vi.hoisted(() => ({
  session: vi.fn(),
  user: vi.fn(),
}))
vi.mock("./account-service-adapter.js", () => ({
  getAccountSessionId: session,
}))
vi.mock("./account-service-boundary.js", () => ({
  getCurrentAccountReadUser: user,
}))

const env = {
  NODE_ENV: "development",
  COWARDS_LOCAL_WORKSHOP: "1",
  COWARDS_GO_AUTH_SESSION: "1",
  COWARDS_REQUIRE_ACCOUNT: "1",
  DATABASE_URL: "postgresql://127.0.0.1/cowards_workshop_test",
  COWARDS_GO_BACKEND_URL: "http://127.0.0.1:8087",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: "internal",
}

describe("Workshop ownership", () => {
  it("forwards the server-resolved owner only to private practice reads", async () => {
    session.mockResolvedValue("private-cookie")
    user.mockResolvedValue({ id: "user:verified", handle: "verified" })
    const read = vi.fn(async () =>
      Response.json({ series: [], runs: [], chronicle: {} }),
    )
    expect(await readPracticeSeriesHistory(env, read)).toEqual([])
    expect(await readRecentSolo(env, read)).toEqual([])
    expect(read).toHaveBeenNthCalledWith(
      2,
      env.COWARDS_GO_BACKEND_URL + "/internal/workshop/tests",
      expect.objectContaining({
        cache: "no-store",
        headers: {
          "x-cowards-internal-token": "internal",
          "x-cowards-workshop-owner": "user:verified",
        },
      }),
    )
    await readPracticeChronicle(
      "match:match-set:workshop:practice:duel-v1:41875f1e-d2c9-44e8-a868-00a598b9abd6:1",
      env,
      read,
    )
    expect(read).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: {
          "x-cowards-internal-token": "internal",
          "x-cowards-workshop-owner": "user:verified",
        },
      }),
    )
    expect(read).toHaveBeenNthCalledWith(
      3,
      expect.any(String),
      expect.objectContaining({
        headers: { "x-cowards-internal-token": "internal" },
      }),
    )
    expect(JSON.stringify(read.mock.calls)).not.toContain("private-cookie")
  })

  it("never falls back to the shared guest for a stale session or a failed auth read", async () => {
    const guestEnabled = { ...env, COWARDS_REQUIRE_ACCOUNT: "0" }
    session.mockResolvedValue("")
    expect(await workshopOwner(env)).toBeNull()
    expect(await workshopOwner(guestEnabled)).toMatchObject({
      id: "user:local",
    })
    session.mockResolvedValue("expired")
    user.mockResolvedValue(null)
    const read = vi.fn()
    expect(await readPracticeSeriesHistory(guestEnabled, read)).toBeNull()
    await expect(readRecentSolo(guestEnabled, read)).rejects.toThrow()
    expect(read).not.toHaveBeenCalled()
    user.mockRejectedValue(new Error("auth unavailable"))
    await expect(workshopOwner(guestEnabled)).rejects.toThrow(
      "auth unavailable",
    )
  })
})
