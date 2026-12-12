import { describe, expect, it } from "vitest"
import type { FullBoardSnapshot, SoldierSnapshot } from "@cowards/spec"
import type { ReplayMetadataDto, ReplayTimelineEntryDto } from "../../types.js"
import { buildPracticeReview } from "./practice-review.js"
import { getEventCalloutDescriptor } from "./replay-board-model.js"

const local = "player:workshop-local"
const metadata: ReplayMetadataDto = {
  matchId: "match:practice",
  arenaVariantId: "arena:smoke:v1",
  bottomPlayerId: "opponent",
  topPlayerId: local,
  chronicleId: "chronicle:practice",
  hash: "hash",
  schemaVersion: "chronicle-v1.4",
  eventCount: 0,
  snapshotCount: 0,
  outcome: { type: "DRAW" },
}
function soldier(
  id: string,
  x: number,
  status: SoldierSnapshot["status"] = "ACTIVE",
): SoldierSnapshot {
  return {
    id,
    ownerPlayerId: id === "enemy" ? "opponent" : local,
    status,
    position: status === "FALLEN" ? null : { x, y: 0 },
    facing: status === "FALLEN" ? null : id === "enemy" ? "LEFT" : "RIGHT",
    lastSuccessfulMoveDirection: null,
  }
}
function frame(
  sequence: number,
  type: ReplayTimelineEntryDto["type"],
  soldiers: SoldierSnapshot[],
  payload: ReplayTimelineEntryDto["payload"] = {},
) {
  const board: FullBoardSnapshot = {
    bounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
    terrainStones: [],
    soldiers,
  }
  const event: ReplayTimelineEntryDto = {
    sequence,
    type,
    payload,
    context: {},
    privacy: "public",
    label: type,
  }
  return { state: { sequence, board }, event }
}
function replay(...frames: ReturnType<typeof frame>[]) {
  return {
    mode: "public" as const,
    metadata,
    timeline: frames.map((f) => f.event),
    states: frames.map((f) => f.state),
  }
}

describe("local practice review", () => {
  it("follows the local side in a mutual Backstab and links its later confirmation to the original change", () => {
    const initial = [soldier("enemy", 2), soldier("a", 3), soldier("b", 5)]
    const hit = [
      soldier("enemy", 2, "STONE"),
      soldier("a", 3, "STONE"),
      initial[2]!,
    ]
    const data = replay(
      frame(0, "MATCH_STARTED", initial),
      frame(3, "BACKSTAB_RESOLVED", hit, {
        pairs: [
          { attackerId: "a", victimId: "enemy" },
          { attackerId: "enemy", victimId: "a" },
        ],
      }),
      frame(4, "SOLDIER_STONED", hit, {
        soldierId: "enemy",
        reason: "BACKSTAB",
      }),
      frame(5, "SOLDIER_STONED", hit, { soldierId: "a", reason: "BACKSTAB" }),
    )
    const result = buildPracticeReview(data)!
    expect(result).toMatchObject({
      side: "Orange",
      opponentRemaining: 0,
      remaining: 1,
      changes: [
        {
          index: 1,
          sequence: 3,
          confirmations: [3],
          cause: "Backstab",
          soldierId: "a",
          remaining: 1,
        },
      ],
    })
    expect(result.changes[0]!.before).toContain("faces right")
    expect(result.changes[0]!.after).toContain(
      "opponent also lost 1 ACTIVE Soldier",
    )
    const arrow = getEventCalloutDescriptor(
      data.timeline[1]!,
      data.states[0]!.board,
      data.states[1]!.board,
      result.changes[0]!.soldierId,
    )
    expect(arrow).toMatchObject({ from: { x: 2, y: 0 }, to: { x: 3, y: 0 } })
  })

  it("separates earlier STONE from simultaneous final falls and counts each Soldier once", () => {
    const initial = [soldier("a", 3), soldier("b", 4), soldier("c", 5)]
    const stoned = [soldier("a", 3, "STONE"), ...initial.slice(1)]
    const fallen = initial.map((s) => soldier(s.id, 0, "FALLEN"))
    const data = replay(
      frame(0, "MATCH_STARTED", initial),
      frame(1, "SOLDIER_STONED", stoned, {
        reason: "NO_ADVANCE",
        soldierId: "a",
      }),
      frame(2, "CONTRACTION_RESOLVED", fallen),
      ...fallen.map((s, i) =>
        frame(i + 3, "SOLDIER_FELL", fallen, {
          soldierId: s.id,
          reason: "BOARD_CONTRACTION",
        }),
      ),
    )
    expect(buildPracticeReview(data)?.changes).toMatchObject([
      {
        sequence: 1,
        cause: "No Advance",
        label: "Soldier 1",
        remaining: 2,
        confirmations: [],
      },
      {
        sequence: 2,
        cause: "Contraction",
        label: "Soldiers 2, 3",
        remaining: 0,
        confirmations: [4, 5],
      },
    ])
  })

  it.each([
    ["SOLDIER_STONED", "TURN_TO_STONE", "Chose STONE"],
    ["SOLDIER_FELL", "MOVED_OFF_BOARD", "Moved off"],
    ["PUSH_RESOLVED", "PUSHED_OFF_BOARD", "Pushed off"],
  ] as const)(
    "describes %s via the public board and event",
    (type, reason, cause) => {
      const data = replay(
        frame(0, "MATCH_STARTED", [soldier("a", 0)]),
        frame(
          1,
          type,
          [soldier("a", 0, type === "SOLDIER_STONED" ? "STONE" : "FALLEN")],
          type === "PUSH_RESOLVED"
            ? { pushedOffBoard: true, targetSoldierId: "a" }
            : { reason, soldierId: "a" },
        ),
      )
      expect(buildPracticeReview(data)?.changes[0]?.cause).toBe(cause)
    },
  )

  it("excludes private reasons, owner views, non-local sides and incomplete reconstructions", () => {
    const data = replay(
      frame(0, "MATCH_STARTED", [soldier("a", 4)]),
      frame(1, "SOLDIER_STONED", [soldier("a", 4, "STONE")], {
        reason: "NO_ADVANCE",
        strategyMemory: "private",
      }),
    )
    data.timeline[1]!.privacy = "owner"
    const review = buildPracticeReview(data)
    expect(review?.changes[0]?.cause).toBe("STONE")
    expect(JSON.stringify(review)).not.toContain("private")
    expect(buildPracticeReview({ ...data, mode: "owner" })).toBeNull()
    expect(
      buildPracticeReview({
        ...data,
        metadata: { ...metadata, topPlayerId: "another-player" },
      }),
    ).toBeNull()
    expect(
      buildPracticeReview({ ...data, states: data.states.slice(1) }),
    ).toBeNull()
  })
})
