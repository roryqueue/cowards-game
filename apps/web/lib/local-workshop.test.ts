import { describe, expect, it, vi } from "vitest"
import { createMatchReplayServer } from "../app/matches/server.js"
import {
  readPracticeTestSummary,
  readRecentSolo,
  workshopRuntimeEndpoint,
} from "./local-workshop.js"

const env = {
  NODE_ENV: "development",
  COWARDS_LOCAL_WORKSHOP: "1",
  DATABASE_URL: "postgresql://127.0.0.1/cowards_workshop_test",
  COWARDS_GO_BACKEND_URL: "http://127.0.0.1:8087",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: "test-internal",
  COWARDS_RUNTIME_SERVICE_URL: "http://127.0.0.1:3107",
}
const matchSetId =
  "match-set:workshop:practice:41875f1e-d2c9-44e8-a868-00a598b9abd6"
const match = {
  matchId: `match:${matchSetId}:0`,
  status: "complete",
  bottomPlayerId: "player:workshop-local",
  topPlayerId: "player:opponent:cautious",
  hasReplay: true,
}

describe("local Workshop service reads", () => {
  it("reads one authenticated, unranked practice Match without forwarding private fields", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ matches: [{ ...match, source: "private" }] }),
    )
    const dto = await readPracticeTestSummary(matchSetId, env, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledWith(
      `${env.COWARDS_GO_BACKEND_URL}/internal/workshop/tests/${encodeURIComponent(matchSetId)}`,
      expect.objectContaining({
        redirect: "error",
        cache: "no-store",
        headers: { "x-cowards-internal-token": "test-internal" },
      }),
    )
    expect(dto?.summary.matches).toEqual([match])
    expect(dto?.summary.scoring.rankings).toEqual([])
  })

  it("recognizes top starts in status and rejects mismatched seats", async () => {
    const read = (bottomPlayerId: string) =>
      readPracticeTestSummary(matchSetId, env, async () =>
        Response.json({
          matches: [
            { ...match, bottomPlayerId, topPlayerId: match.bottomPlayerId },
          ],
        }),
      )
    expect((await read(match.topPlayerId))?.summary).toMatchObject({
      startingSide: "top",
    })
    await expect(read(match.bottomPlayerId)).rejects.toThrow("Mismatched")
    await expect(read("player:opponent:other")).rejects.toThrow("Mismatched")
  })

  it("keeps only valid solo opponent IDs across owner history and status", async () => {
    const valid =
      "strategy-revision:structured-v1:stone-cover-v1:" + "a".repeat(64)
    for (const opponentRevisionId of [
      valid,
      undefined,
      "private",
      { source: "private" },
    ]) {
      const row = {
        matchSetId,
        revisionId:
          "strategy-revision:workshop:typescript:structured-v1:stone-cover-v1:" +
          "b".repeat(64),
        arenaVariantId: "arena:smoke:v1",
        opponentRevisionId,
        source: "private",
        match: { ...match, awarenessGrid: "private" },
      }
      const [run] = await readRecentSolo(env, async () =>
        Response.json({ runs: [row] }),
      )
      const status = await readPracticeTestSummary(matchSetId, env, async () =>
        Response.json({ ...row, matches: [row.match] }),
      )
      expect(run?.summary.opponentRevisionId).toBe(
        opponentRevisionId === valid ? valid : undefined,
      )
      expect(status?.summary).toEqual(run?.summary)
      expect(JSON.stringify([run, status])).not.toContain("private")
    }
  })

  it("does not contact an external host, a non-practice ID, or a production database", async () => {
    const fetchImpl = vi.fn()
    for (const change of [
      { NODE_ENV: "production" },
      { COWARDS_GO_BACKEND_URL: "http://remote.test" },
      { COWARDS_GO_BACKEND_INTERNAL_TOKEN: "" },
      { DATABASE_URL: "postgresql://127.0.0.1/cowards_game" },
    ]) {
      await expect(
        readPracticeTestSummary(matchSetId, { ...env, ...change }, fetchImpl),
      ).rejects.toThrow()
    }
    expect(() =>
      workshopRuntimeEndpoint({
        ...env,
        COWARDS_RUNTIME_SERVICE_URL: "http://remote.test",
      }),
    ).toThrow()
    await expect(
      readPracticeTestSummary(matchSetId + "/../", env, fetchImpl),
    ).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("rejects mismatched results and fails closed on invalid Chronicle data", async () => {
    await expect(
      readPracticeTestSummary(matchSetId, env, async () =>
        Response.json({ matches: [{ ...match, matchId: "another-match" }] }),
      ),
    ).rejects.toThrow("Mismatched")
    const withPool = vi.fn()
    const server = createMatchReplayServer({
      env,
      withPool,
      fetchImpl: async () =>
        Response.json({ chronicle: { source: "private" } }),
    })
    const result = await server.getMatchReplay(match.matchId, {
      allowOwnerDebug: true,
      mode: "owner",
      ownerPlayerId: match.bottomPlayerId,
    })
    expect(result).toMatchObject({
      status: "unavailable",
      reason: "invalid-chronicle",
    })
    expect(JSON.stringify(result)).not.toContain("private")
    expect(withPool).not.toHaveBeenCalled()
  })
})
