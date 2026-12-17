import { describe, expect, it, vi } from "vitest"
import {
  practiceSeriesSlot,
  parsePracticeSeriesMatchId,
  PRACTICE_SERIES_SIZE,
} from "@cowards/spec"
import {
  allowLocalWorkshopWrite,
  isPracticeMatch,
  readPracticeSeriesHistory,
  readPracticeTestSummary,
} from "./local-workshop.js"
import type { PracticeSeries } from "../app/workshop/types.js"
import {
  canCompareRuns,
  practiceEvents,
  seriesStats,
  comparePracticeSeries,
  seriesReviewTarget,
} from "../app/workshop/practice-results.js"

const env = {
  NODE_ENV: "development",
  COWARDS_LOCAL_WORKSHOP: "1",
  DATABASE_URL: "postgresql://localhost/cowards_workshop_test",
  COWARDS_GO_BACKEND_URL: "http://127.0.0.1:8087",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: "local",
}
const matchSetId =
  "match-set:workshop:practice:series-v1:41875f1e-d2c9-44e8-a868-00a598b9abd6"
const arenaVariantId = "arena:smoke:v1"
const revisionId = "strategy-revision:workshop:typescript:" + "f".repeat(64)
const local = "player:workshop-local"
const raw = () => {
  const rows = Array.from({ length: PRACTICE_SERIES_SIZE }, (_, i) =>
    practiceSeriesSlot(i),
  )
  return {
    revisionId,
    arenaVariantId,
    opponentRevisionIds: rows.map(
      ({ index }) =>
        "strategy-revision:" + String(Math.floor(index / 4)).repeat(64),
    ),
    matches: rows.map(({ index, bottomPlayerId, topPlayerId }) => ({
      matchId: `match:${matchSetId}:${index}`,
      bottomPlayerId,
      topPlayerId,
      status: "complete",
      hasReplay: true,
      outcome: { type: "WIN", winnerPlayerId: local },
      review: {
        backstabs: 1,
        falls: 0,
        noAdvance: 0,
        chosenStone: 2,
        violations: 0,
        firstSequence: 22,
        source: "secret",
      },
      strategyMemory: "secret",
    })),
  }
}
async function read(value: unknown, id = matchSetId) {
  const result = await readPracticeTestSummary(id, env, async () =>
    Response.json(value),
  )
  return result?.summary as PracticeSeries
}
describe("Local practice series", () => {
  it("binds all twenty positions to the fixed roster and replay routes", async () => {
    const data = await read(raw())
    expect(data.conditions).toHaveLength(20)
    expect(data.conditions.filter((c) => c.side === "bottom")).toHaveLength(10)
    expect(data.conditions.filter((c) => c.first)).toHaveLength(10)
    expect(
      new Set(
        data.conditions.map((c) => [c.opponent, c.side, c.first].join("/")),
      ).size,
    ).toBe(20)
    expect(data.matches.every((m) => isPracticeMatch(m.matchId, env))).toBe(
      true,
    )
    expect(JSON.stringify(data)).not.toContain("secret")
    for (const value of ["00", "-1", "20", "2.1", "1/path", "1\n"]) {
      expect(
        parsePracticeSeriesMatchId("match:" + matchSetId + ":" + value),
      ).toBeNull()
    }
    expect(() => practiceSeriesSlot(20)).toThrow()
    expect(() => practiceSeriesSlot(0.5)).toThrow()
  })
  it("maps every rematch to its four original positions, events and replay links", async () => {
    const full = await read(raw())
    const runs: PracticeSeries[] = []
    for (let offset = 0; offset < 20; offset += 4) {
      const { slug } = practiceSeriesSlot(offset)
      const id = matchSetId.replace("series-v1", "rematch-v1:" + slug)
      const input = raw()
      input.matches = input.matches.slice(offset, offset + 4)
      input.opponentRevisionIds = input.opponentRevisionIds.slice(
        offset,
        offset + 4,
      )
      input.matches.forEach((match, i) => {
        match.matchId = `match:${id}:${i}`
        expect(parsePracticeSeriesMatchId(match.matchId)).toBe(offset + i)
      })
      input.matches[0]!.outcome.winnerPlayerId = input.matches[0]!.topPlayerId
      input.matches[0]!.review.backstabs = 3
      const run = await read(input, id)
      runs.push(run)
      expect(run.rematchOpponent).toBe(slug)
      expect(canCompareRuns(run, full)).toBe(true)
      const port = {
        ...run,
        revisionId: revisionId.replace(
          "typescript:",
          "typescript:relative-v1:",
        ),
      }
      expect(canCompareRuns(port, full)).toBe(false)
      expect(comparePracticeSeries(port, full)).toBeNull()
      expect(canCompareRuns(full, run)).toBe(false)
      expect(comparePracticeSeries(full, run)).toBeNull()
      expect(comparePracticeSeries(run, full)).toMatchObject({
        matches: full.matches.slice(offset, offset + 4),
        worse: 1,
        winDelta: -1,
        events: { backstabs: 4 },
      })
      expect(practiceEvents(run.conditions)).toMatchObject({
        backstabs: 6,
        chosenStone: 8,
      })
      expect(
        comparePracticeSeries(run, { ...run, matchSetId: id + "2" }),
      ).toMatchObject({ winDelta: 0 })
      expect(
        comparePracticeSeries(run, { ...full, status: "degraded" }),
      ).toBeNull()
      expect(JSON.stringify(run)).not.toContain("secret")
      expect(
        await readPracticeSeriesHistory(env, async () =>
          Response.json({
            series: [
              {
                revisionId,
                arenaVariantId,
                matchSetId: id,
                rematchOpponent: "untrusted",
              },
            ],
          }),
        ),
      ).toEqual([
        { revisionId, arenaVariantId, matchSetId: id, rematchOpponent: slug },
      ])
      input.matches[0]!.matchId = "match:" + id + ":4"
      await expect(read(input, id)).rejects.toThrow()
      input.matches.pop()
      await expect(read(input, id)).rejects.toThrow()
    }
    expect(canCompareRuns(runs[0]!, runs[1]!)).toBe(false)
    expect(comparePracticeSeries(runs[0]!, runs[1]!)).toBeNull()
    full.conditions[16]!.opponentRevisionId = "changed"
    expect(comparePracticeSeries(runs[4]!, full)).toBeNull()
  })

  it("accepts four language IDs and prevents cross-arena comparisons", async () => {
    const smoke = await read(raw())
    for (const language of ["typescript", "python", "rust", "zig"]) {
      const standard = await read({
        ...raw(),
        revisionId: revisionId.replace("typescript", language),
        arenaVariantId: "arena:standard-cross:v1",
      })
      expect(
        canCompareRuns(standard, { ...smoke, matchSetId: "another" }),
      ).toBe(false)
      expect(comparePracticeSeries(standard, smoke)).toBeNull()
    }
    await expect(
      read({ ...raw(), arenaVariantId: "arena:open-field:v1" }),
    ).rejects.toThrow("arena")
    await expect(read({ ...raw(), arenaVariantId: undefined })).rejects.toThrow(
      "arena",
    )
  })

  it("rejects malformed rematch IDs before calling the backend", async () => {
    const fetcher = vi.fn()
    for (const bad of [
      "",
      "Cautious",
      "unknown",
      "reckless:0",
      "cautious/../reckless",
    ]) {
      const id = matchSetId.replace("series-v1", "rematch-v1:" + bad)
      expect(isPracticeMatch("match:" + id + ":0", env)).toBe(false)
      expect(await readPracticeTestSummary(id, env, fetcher)).toBeNull()
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("rejects missing, reordered, foreign or inconsistent results", async () => {
    for (const change of [
      (data: ReturnType<typeof raw>) => data.matches.pop(),
      (data: ReturnType<typeof raw>) => data.matches.reverse(),
      (data: ReturnType<typeof raw>) =>
        (data.matches[1]!.outcome.winnerPlayerId = "other"),
      (data: ReturnType<typeof raw>) =>
        (data.opponentRevisionIds[2] = data.opponentRevisionIds[5]!),
      (data: ReturnType<typeof raw>) =>
        (data.matches[12]!.review.backstabs = -1),
      (data: ReturnType<typeof raw>) => (data.matches[2]!.hasReplay = false),
      (data: ReturnType<typeof raw>) =>
        (data.matches[7]!.topPlayerId = "wrong"),
    ]) {
      const data = raw()
      change(data)
      await expect(read(data)).rejects.toThrow()
    }
  })
  it("counts only decided Matches and withholds comparisons on pending and failed rows", async () => {
    const value = raw()
    const before = await read(value)
    const unfinished = (i: number, status: string) => {
      const slot = value.matches[i]!
      Object.assign(slot, {
        status,
        hasReplay: false,
        outcome: undefined,
        review: undefined,
      })
    }
    unfinished(0, "failed_system")
    unfinished(1, "running")
    const partial = await read(value)
    expect(partial.status).toBe("running")
    expect(seriesStats(partial)).toMatchObject({
      wins: 18,
      losses: 0,
      errors: 1,
      finished: 19,
    })
    expect(comparePracticeSeries(partial, before)).toBeNull()
    unfinished(1, "failed_system")
    const degraded = await read(value)
    expect(degraded.status).toBe("degraded")
    expect(comparePracticeSeries(degraded, before)).toBeNull()
    value.matches.forEach((_, i) => unfinished(i, "failed_system"))
    expect((await read(value)).status).toBe("failed_system")
  })
  it("distinguishes improved positions from new losses on the opposite side", async () => {
    const data = raw()
    data.matches[0]!.outcome.winnerPlayerId = data.matches[0]!.topPlayerId
    const before = await read(data)
    const next = raw()
    next.matches[2]!.outcome.winnerPlayerId = next.matches[2]!.bottomPlayerId
    Object.assign(next.matches[4]!, { outcome: { type: "DRAW" } })
    const after = await read(next)
    expect(seriesStats(after)).toMatchObject({ wins: 18, losses: 1, draws: 1 })
    expect(comparePracticeSeries(after, before)).toMatchObject({
      improved: 1,
      worse: 2,
      winDelta: -1,
    })
    after.conditions[8]!.opponentRevisionId = "different"
    expect(comparePracticeSeries(after, before)).toBeNull()
  })
  it("exposes only local series references, and only in local mode", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        series: [{ revisionId, arenaVariantId, matchSetId, source: "private" }],
      }),
    )
    expect(await readPracticeSeriesHistory({}, fetchImpl)).toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(await readPracticeSeriesHistory(env, fetchImpl)).toEqual([
      { revisionId, arenaVariantId, matchSetId },
    ])
    await expect(
      readPracticeSeriesHistory(env, async () =>
        Response.json({
          series: [{ revisionId, arenaVariantId, matchSetId: "invalid" }],
        }),
      ),
    ).rejects.toThrow()
  })
})

it("keeps browser-initiated local writes on the Workshop origin", () => {
  vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
  try {
    const local = "http://127.0.0.1:3000"
    const write = (origin: string, media = "application/json; charset=utf-8") =>
      allowLocalWorkshopWrite(
        new Request(local + "/api/workshop/tests", {
          method: "POST",
          headers: { origin, "content-type": media },
        }),
      )
    expect(write(local)).toBe(true)
    expect(write(local, "text/plain")).toBe(false)
    expect(write("null")).toBe(false)
    expect(write("http://127.0.0.1:3001")).toBe(false)
    expect(write("https://other.test")).toBe(false)
  } finally {
    vi.unstubAllEnvs()
  }
})

it("highlights repeated losses unless a new regression offers a better comparison", async () => {
  const input = raw()
  expect(seriesReviewTarget(await read(input))).toBeNull()
  for (const i of [1, 8, 9, 10]) {
    const row = input.matches[i]!
    row.outcome.winnerPlayerId =
      row.bottomPlayerId === local ? row.topPlayerId : row.bottomPlayerId
  }
  const data = await read(input)
  expect(seriesReviewTarget(data)).toEqual({
    index: 8,
    count: 3,
    setbacks: false,
  })
  expect(
    seriesReviewTarget(
      data,
      data.matches.map((_, i) => (i === 1 ? -1 : 0)),
    ),
  ).toEqual({ index: 1, count: 1, setbacks: true })
})
