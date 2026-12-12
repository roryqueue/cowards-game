import { describe, expect, it } from "vitest"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
} from "@cowards/spec"
import { analyze, readMatrix } from "./analysis.js"
import {
  arenas,
  contactProbes,
  contactSchedule,
  defenders,
  player,
  probes,
  probeSource,
  pursuers,
  schedule,
} from "./design.js"
import { causes, revision } from "./execute.js"

describe("two-arena balance study", () => {
  it("uses each geometry and every side and initiative combination once per pairing", () => {
    expect(arenas.map((a) => a.name)).toEqual(["Smoke", "Standard Cross"])
    expect(new Set(arenas.map((a) => a.semanticGeometryHash)).size).toBe(2)
    expect(schedule).toHaveLength(96)
    expect(new Set(schedule.map((t) => t.condition.conditionId)).size).toBe(
      schedule.length,
    )
    for (const arena of arenas) {
      const { minX, minY, maxX, maxY } = arena.initialBounds
      const points = [
        ...BOTTOM_STARTING_POSITIONS,
        ...TOP_STARTING_POSITIONS,
        ...arena.terrainStones,
      ]
      expect(new Set(points.map(({ x, y }) => x + "," + y)).size).toBe(
        points.length,
      )
      expect(
        points.every(
          ({ x, y }) => x >= minX && x <= maxX && y >= minY && y <= maxY,
        ),
      ).toBe(true)
      for (const a of [...defenders, ...probes]) {
        for (const b of [...defenders, ...pursuers]) {
          const trials = schedule.filter(
            (t) => t.arena === arena && t.a === a && t.b === b,
          )
          if (!trials.length) {
            expect(defenders).toContain(a)
            expect(defenders).toContain(b)
            continue
          }
          expect(
            trials.map(({ condition: c }) => [
              c.bottomPlayerId,
              c.initialInitiativePlayerId,
            ]),
          ).toEqual([
            [player(a), player(a)],
            [player(a), player(b)],
            [player(b), player(a)],
            [player(b), player(b)],
          ])
        }
      }
    }
  })
  it("keeps all 32 pilot positions per variant and adds an independent defender", () => {
    const layout = (t: (typeof schedule)[number]) => [
      t.b,
      t.arena.semanticGeometryHash,
      t.condition.baseSeed,
      player(t.a) === t.condition.bottomPlayerId,
      player(t.a) === t.condition.initialInitiativePlayerId,
    ]
    const original = schedule.filter((t) => t.a === "separate").map(layout)
    expect(original).toHaveLength(32)
    for (const a of [...contactProbes, "sentinel"]) {
      expect(contactSchedule.filter((t) => t.a === a).map(layout)).toEqual(
        original,
      )
    }
    expect(
      new Set(
        [...schedule, ...contactSchedule].map((t) => t.condition.conditionId),
      ).size,
    ).toBe(192)
  })
  it("holds selection, mobility constraints and ties fixed across probes", () => {
    expect(
      probeSource("separate").replace("preference = 1", "preference = -1"),
    ).toBe(probeSource("approach"))
    expect(
      probeSource("separate-contact").replace(
        "preference = 1",
        "preference = -1",
      ),
    ).toBe(probeSource("approach-contact"))
    expect(new Set(hashes.values()).size).toBe(9)
  })
  it("counts the first ACTIVE loss once per Soldier, including simultaneous losses", () => {
    const events = [
      {
        type: "SOLDIER_STONED",
        sequence: 1,
        payload: { soldierId: "a", reason: "BACKSTAB" },
      },
      {
        type: "SOLDIER_STONED",
        sequence: 2,
        payload: { soldierId: "b", reason: "BACKSTAB" },
      },
      {
        type: "SOLDIER_FELL",
        sequence: 3,
        payload: { soldierId: "b", reason: "BOARD_CONTRACTION" },
      },
      {
        type: "SOLDIER_FELL",
        sequence: 4,
        payload: { soldierId: "c", reason: "PUSHED_OFF_BOARD" },
      },
      {
        type: "SOLDIER_STONED",
        sequence: 5,
        payload: { soldierId: "d", reason: "NO_ADVANCE" },
      },
      {
        type: "SOLDIER_STONED",
        sequence: 6,
        payload: { soldierId: "e", reason: "TURN_TO_STONE" },
      },
    ] as const
    expect(causes(events, new Set(["a", "b", "d", "e", "f"]))).toMatchObject({
      backstab: 2,
      active: 1,
      pushed: 0,
      contraction: 0,
      noAdvance: 1,
      chosenStone: 1,
    })
  })
})

const stats = {
  active: 0,
  backstab: 8,
  noAdvance: 0,
  chosenStone: 0,
  contraction: 0,
  pushed: 0,
  other: 0,
  advances: 1,
  pushes: 0,
}
const hashes = new Map(
  [
    ...defenders,
    ...pursuers,
    ...probes,
    ...contactProbes,
    "sentinel" as const,
  ].map((k) => [k, revision(k).sourceHash]),
)
function fixture(trials = schedule) {
  const winner = { ...stats, active: 1, backstab: 7 }
  return trials.map(({ id, a, b, condition }) => {
    const result = a.startsWith("separate")
      ? ["W", "L", "W", "D"][condition.ordinal]
      : "D"
    return {
      id,
      conditionId: condition.conditionId,
      hashA: hashes.get(a),
      hashB: hashes.get(b),
      result,
      violations: 0,
      a: result === "W" ? winner : stats,
      b: result === "L" ? winner : stats,
    }
  })
}

describe("complete study comparisons", () => {
  it("pairs by opponent, arena, side and initiative, including draws, regardless of completion order", () => {
    const data = fixture()
    data[0]!.violations = 1
    const result = analyze(data.reverse())
    expect(result.matchesWithViolations).toEqual([schedule[0]!.id])
    expect(result.starter?.total).toMatchObject({ draws: 32, points: 16 })
    expect(result.separateMinusApproach.total).toEqual({
      better: 16,
      same: 8,
      worse: 8,
      pointDelta: 4,
    })
    expect(result.separateMinusApproach.initiative).toMatchObject({
      first: { better: 16 },
      second: { same: 8, worse: 8 },
    })
    expect(result.separateMinusApproach.arena).toMatchObject({
      Smoke: { pointDelta: 2 },
      "Standard Cross": { pointDelta: 2 },
    })
  })
  it("compares only the two contact variants and rejects mixed studies or bad counts", () => {
    const data = fixture(contactSchedule).map((row) => ({
      ...row,
      observations: { adjacent: 1, distant: 2, unseen: 3 },
    }))
    const result = analyze(data, "contact")
    expect(result.starter).toBeUndefined()
    expect(result.policies.sentinel).toMatchObject({
      total: {
        draws: 32,
        observations: { adjacent: 32, distant: 64, unseen: 96 },
      },
    })
    expect(result.separateMinusApproach.total).toEqual({
      better: 16,
      same: 8,
      worse: 8,
      pointDelta: 4,
    })
    expect(() => analyze(data)).toThrow()
    expect(() => analyze(fixture(), "contact")).toThrow()
    expect(() => analyze(data, "typo")).toThrow()
    data[0]!.observations.distant = -1
    expect(() => analyze(data, "contact")).toThrow("Invalid observation count")
  })
  it("rejects partial, repeated, failed, malformed, reordered-condition and changed-revision data", () => {
    const data = fixture()
    expect(() => readMatrix(data.slice(1))).toThrow()
    for (const change of [
      { id: data[1]!.id },
      { conditionId: data[1]!.conditionId },
      { missing: true },
      { hashA: "changed" },
      { hashB: "changed" },
      { result: "FAILED" },
      { result: "W" },
      { violations: -1 },
      { a: { ...stats, active: 1 } },
      { b: { ...stats, noAdvance: -1 } },
    ]) {
      expect(() =>
        readMatrix([{ ...data[0], ...change }, ...data.slice(1)]),
      ).toThrow()
    }
  })
})
