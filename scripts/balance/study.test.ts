import { describe, expect, it } from "vitest"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
} from "@cowards/spec"
import {
  analyze,
  analyzeChallenge,
  analyzeRecovery,
  readMatrix,
} from "./analysis.js"
import {
  arenas,
  challengers,
  challengeSchedule,
  contactProbes,
  contactSchedule,
  defenders,
  player,
  probes,
  probeSource,
  pursuers,
  references,
  recoverySchedule,
  schedule,
  sentinels,
} from "./design.js"
import { causes, centerCount, revision } from "./execute.js"

describe("two-arena balance study", () => {
  it("freezes Sentinel and schedules both arenas and four starts once for every challenge pairing", () => {
    expect(revision("sentinel").sourceHash).toBe(
      "62a3bf6ebb9675b7f873efdfa72f4f4e63c6a287489350120633b7324c25ab80",
    )
    expect(challengeSchedule).toHaveLength(96)
    expect(
      new Set(challengeSchedule.map((t) => t.condition.conditionId)).size,
    ).toBe(96)
    for (const key of challengers) {
      for (const other of [...references, ...challengers]) {
        if (key === other) continue
        for (const arena of arenas) {
          const games = challengeSchedule.filter(
            (t) =>
              t.arena === arena &&
              ((t.a === key && t.b === other) ||
                (t.a === other && t.b === key)),
          )
          expect(
            games
              .map(({ condition: c }) => [
                player(key) === c.bottomPlayerId,
                player(key) === c.initialInitiativePlayerId,
              ])
              .sort(),
          ).toEqual([
            [false, false],
            [false, true],
            [true, false],
            [true, true],
          ])
        }
      }
    }
  })
  it("counts only ACTIVE Soldiers in the central four rows and columns", () => {
    const soldier = {
      id: "a",
      ownerPlayerId: "player:a",
      facing: "UP",
      status: "ACTIVE",
      lastSuccessfulMoveDirection: null,
      position: { x: 4, y: 7 },
    } as const
    expect(
      centerCount([
        soldier,
        { ...soldier, position: { x: 7, y: 4 } },
        { ...soldier, position: { x: 3, y: 7 } },
        { ...soldier, position: { x: 4, y: 8 } },
        { ...soldier, status: "STONE" },
        { ...soldier, status: "FALLEN", position: null },
      ]),
    ).toBe(2)
  })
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
    expect(new Set(hashes.values()).size).toBe(13)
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
    ...challengers,
    ...sentinels,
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
  it("repeats the exact challenge starts for both Sentinel revisions", () => {
    const original = challengeSchedule.filter((t) => t.b === "sentinel")
    expect(original).toHaveLength(24)
    expect(recoverySchedule).toHaveLength(48)
    expect(recoverySchedule.filter((t) => t.b === "sentinel")).toEqual(
      original.map((t) => ({ ...t, measureRecovery: true })),
    )
    const starts = (t: (typeof recoverySchedule)[number]) => [
      t.a,
      t.arena.semanticGeometryHash,
      t.condition.baseSeed,
      t.condition.bottomPlayerId === player(t.a),
      t.condition.initialInitiativePlayerId === player(t.a),
    ]
    const layouts = sentinels.map((key) =>
      recoverySchedule.filter((t) => t.b === key).map(starts),
    )
    expect(layouts[0]).toEqual(layouts[1])
  })
  it("pairs positions from Sentinel's perspective and accounts for each displacement", () => {
    const rows = fixture(recoverySchedule).map((row, i) => {
      const trial = recoverySchedule[i]!
      const win = trial.b === "sentinel-v2" && trial.condition.ordinal === 0
      return {
        ...row,
        center: null,
        result: win ? "L" : "D",
        a: { ...stats, pushes: 1 },
        b: win ? { ...stats, active: 1, backstab: 7 } : stats,
        recovery: {
          outward: 1,
          recovered: win ? 1 : 0,
          lost: win ? 0 : 1,
          pending: 0,
        },
      }
    })
    const report = analyzeRecovery(rows.reverse())
    expect(report.total.original).toMatchObject({
      points: 12,
      recovery: { lost: 24 },
    })
    expect(report.total.v2).toMatchObject({
      points: 15,
      recovery: { recovered: 6, lost: 18 },
    })
    expect(report.total.change).toEqual({
      better: 6,
      same: 18,
      worse: 0,
      pointDelta: 3,
    })
    expect(report.opponent.press).toMatchObject({ change: { better: 2 } })
    expect(report.side.top).toMatchObject({ change: { better: 6 } })
    expect(report.initiative.second).toMatchObject({ change: { better: 6 } })
    expect(() => analyzeRecovery(rows.slice(1))).toThrow()
    expect(() => analyzeRecovery([...rows, rows[0]])).toThrow()
    for (const recovery of [
      undefined,
      { outward: 2, recovered: 0, lost: 2, pending: 0 },
      { outward: 1, recovered: 1, lost: 1, pending: 0 },
      { outward: 1, recovered: 0, lost: 0, pending: 1 },
    ]) {
      expect(() =>
        analyzeRecovery([{ ...rows[0], recovery }, ...rows.slice(1)]),
      ).toThrow()
    }
  })
  it("reverses both outcomes and diagnostics for second entrants without double-counting Matches", () => {
    const rows = fixture(challengeSchedule).map((row, i) => ({
      ...row,
      result: "W",
      a: { ...stats, active: 1, backstab: 7 },
      center: i === 0 ? null : { a: 3, b: 2 },
    }))
    const report = analyzeChallenge(rows.reverse())
    expect(report.matches).toBe(96)
    expect(report.sentinel.total).toMatchObject({
      losses: 24,
      points: 0,
      a: { active: 0 },
      b: { active: 24 },
      center: { matches: 23, a: 46, b: 69 },
    })
    expect(report.challengers).toMatchObject({
      citadel: {
        flanker: { total: { wins: 8, points: 8, center: { a: 24, b: 16 } } },
      },
      flanker: {
        citadel: { total: { losses: 8, points: 0, center: { a: 16, b: 24 } } },
      },
    })
    expect(() => analyzeChallenge(rows.slice(1))).toThrow()
    expect(() => analyzeChallenge(fixture(contactSchedule))).toThrow()
    for (const center of [undefined, { a: 9, b: 0 }, { a: 1.5, b: 3 }]) {
      expect(() =>
        analyzeChallenge([{ ...rows[0], center }, ...rows.slice(1)]),
      ).toThrow()
    }
  })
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
