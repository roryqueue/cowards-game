import { describe, expect, it } from "vitest"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
} from "@cowards/spec"
import {
  analyze,
  analyzeChallenge,
  analyzeCounter,
  analyzeCross,
  analyzeIsolation,
  analyzePins,
  analyzeRecovery,
  readMatrix,
} from "./analysis.js"
import {
  arenas,
  challengers,
  challengeSchedule,
  contactProbes,
  contactSchedule,
  counterSchedule,
  crossChallengers,
  crossSchedule,
  defenders,
  extended,
  extendedSchedule,
  field,
  fieldSchedule,
  isolated,
  isolationSchedule,
  newRivals,
  rivalSchedule,
  pinCounterSchedule,
  pinOpponents,
  pinPairs,
  pinSchedule,
  player,
  probes,
  probeSource,
  pursuers,
  references,
  recoverySchedule,
  relayVariants,
  schedule,
  sentinels,
  sideSchedule,
  styles,
  wideField,
  wideCheckSchedule,
  checkTargets,
  checkRivals,
  wideSchedule,
} from "./design.js"
import {
  analyzeField,
  analyzeWideCheck,
  analyzePinCounters,
  bestMix,
  solvePinMix,
} from "./dominance.js"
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
    expect(new Set(hashes.values()).size).toBe(33)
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
    ...extended,
    ...crossChallengers,
    ...newRivals,
    ...pinPairs.map(([on]) => on),
    "relay-open" as const,
    "side-switch" as const,
    "switch" as const,
    "switch-v3" as const,
    ...isolated,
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
  it("prices mixtures with draws, redundant rivals and all four filtered Strategies in use", () => {
    const diagonal = [0.5, 1, 1.5, 2].map((score, i) =>
      Object.fromEntries(
        pinPairs.map(([key], j) => [key, i === j ? score : 0]),
      ),
    )
    // Each rival pays only one column. Equalizing requires weights
    // proportional to the reciprocal of that column's payoff.
    const matrix = {
      a: diagonal[0]!,
      b: diagonal[1]!,
      c: diagonal[2]!,
      d: diagonal[3]!,
      duplicate: diagonal[1]!,
    }
    const mix = solvePinMix(matrix)
    expect(mix).toMatchObject({
      filtered: {
        "citadel-pin": 12,
        "flanker-pin": 6,
        "press-pin": 4,
        relay: 3,
      },
      denominator: 25,
      lowerNumerator: 6,
      upperNumerator: 6,
    })
    const sweep = Object.fromEntries(pinPairs.map(([key]) => [key, 0]))
    expect(solvePinMix({ ...matrix, sweep })).toMatchObject({
      lowerNumerator: 0,
      upperNumerator: 0,
    })
  })
  it("retains the old field and scores each new rival from both entrant slots", () => {
    expect(rivalSchedule.slice(0, 160)).toEqual(pinCounterSchedule)
    expect(rivalSchedule).toHaveLength(256)
    expect(
      new Set(rivalSchedule.map((t) => t.condition.conditionId)).size,
    ).toBe(256)
    for (const key of newRivals)
      for (const [on] of pinPairs)
        for (const arena of arenas) {
          const games = rivalSchedule.filter(
            (t) =>
              t.arena === arena &&
              (on === "relay"
                ? t.a === key && t.b === on
                : t.a === on && t.b === key),
          )
          expect(games.map((t) => t.condition.ordinal)).toEqual([0, 1, 2, 3])
        }
    const rows = fixture(rivalSchedule).map((row, i) => {
      const { a, b } = rivalSchedule[i]!
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: a === "orbit" ? "W" : b === "orbit" ? "L" : "D",
        a: a === "orbit" ? winner : stats,
        b: b === "orbit" ? winner : stats,
      }
    })
    const report = analyzePinCounters(rows.reverse(), "pin-rivals")
    expect(report.challengers).toMatchObject({
      orbit: { "flanker-pin": { wins: 8 }, relay: { wins: 8 } },
      haven: { "citadel-pin": { draws: 8 } },
    })
    for (const { optimal, mix } of report.starts) {
      expect(mix.lowerNumerator).toBe(0)
      expect(mix.upperNumerator).toBe(mix.denominator)
      expect(optimal).toMatchObject({
        lowerNumerator: 0,
        upperNumerator: 0,
        rivals: { orbit: 1 },
      })
    }
    // A sweep by a prior rival belongs only in the expanded field.
    const oldSweep = fixture(rivalSchedule).map((row, i) => {
      const { a, b } = rivalSchedule[i]!
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: a === "anchor" ? "W" : b === "anchor" ? "L" : "D",
        a: a === "anchor" ? winner : stats,
        b: b === "anchor" ? winner : stats,
      }
    })
    for (const group of analyzePinCounters(oldSweep, "pin-rivals").byArena)
      expect(group).toMatchObject({
        optimal: { lowerNumerator: 0, upperNumerator: 0 },
        newRivalsOnly: { lowerNumerator: 2, upperNumerator: 2, denominator: 1 },
      })
    expect(() => analyzePinCounters(rows)).toThrow()
    expect(() => analyzePinCounters(rows.slice(1), "pin-rivals")).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzePinCounters(rows, "pin-rivals")).toThrow(
      "Runtime violation",
    )
  })
  it("scores both orders against the counter's starting side independently of entrant order", () => {
    const schedule = pinCounterSchedule
    expect(schedule).toHaveLength(160)
    expect(new Set(schedule.map((t) => t.condition.conditionId)).size).toBe(160)
    const prior = new Set(
      [...pinSchedule, ...extendedSchedule, ...crossSchedule].map((t) => t.id),
    )
    expect(schedule.filter((t) => prior.has(t.id))).toHaveLength(136)
    const rows = fixture(schedule).map((row, i) => {
      // Bottom wins one initiative order and draws the other.
      const ordinal = schedule[i]!.condition.ordinal
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: ordinal === 0 ? "W" : ordinal === 2 ? "L" : "D",
        a: ordinal === 0 ? winner : stats,
        b: ordinal === 2 ? winner : stats,
      }
    })
    const report = analyzePinCounters(rows.reverse())
    expect(report.starts).toHaveLength(4)
    expect(report.deterministicChoices).toBe(256)
    expect(report.bestGuaranteedPoints).toBe(4)
    for (const { mix } of report.byArena) {
      expect(mix.lowerNumerator).toBe(2 * mix.denominator)
      expect(mix.upperNumerator).toBe(2 * mix.denominator)
    }
    for (const start of report.starts) {
      const expected = start.side === "bottom" ? 0.5 : 1.5
      expect(start.bestFloor).toBe(expected)
      expect(start.mix.lowerNumerator).toBe(expected * start.mix.denominator)
      expect(start.mix.upperNumerator).toBe(expected * start.mix.denominator)
      expect(Object.keys(start.against).sort()).toEqual(
        [
          ...pinOpponents,
          start.arena === "Smoke" ? "flanker" : "harrier",
        ].sort(),
      )
      for (const scores of Object.values(start.against)) {
        expect(Object.values(scores)).toEqual(Array(4).fill(expected))
      }
    }
    // On new data the published weights may cease to be optimal.
    // A single off-support change must leave an explicit gap.
    const data = fixture(schedule).map((row, i) => {
      const win = schedule[i]!.a === "press-pin" && schedule[i]!.b === "scout"
      return {
        ...row,
        center: null,
        result: win ? "W" : "D",
        a: win ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    expect(analyzePinCounters(data).byArena[0]!.mix).toMatchObject({
      lowerNumerator: 4,
      upperNumerator: 6,
      denominator: 2,
    })
    expect(() => analyzePins(rows)).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzePinCounters(rows)).toThrow("Runtime violation")
  })
  it("holds all four starts, both arenas and four opponents fixed for every pin comparison", () => {
    expect(pinSchedule).toHaveLength(256)
    expect(new Set(pinSchedule.map((t) => t.condition.conditionId)).size).toBe(
      256,
    )
    const prior = new Map(
      [...extendedSchedule, ...crossSchedule].map((t) => [t.id, t]),
    )
    expect(pinSchedule.filter((t) => prior.has(t.id))).toHaveLength(144)
    for (const t of pinSchedule)
      if (prior.has(t.id)) expect(t).toEqual(prior.get(t.id))
    for (const pair of pinPairs) {
      for (const key of pair) {
        for (const rival of pinOpponents) {
          for (const arena of arenas) {
            const starts = pinSchedule.filter(
              (t) =>
                t.arena === arena &&
                (pair === relayVariants
                  ? t.a === rival && t.b === key
                  : t.a === key && t.b === rival),
            )
            expect(
              starts
                .map(({ condition: c }) => [
                  c.bottomPlayerId === player(key),
                  c.initialInitiativePlayerId === player(key),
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
    }
  })
  it("separates pin transfer from Relay and scores paired draws and wins in both slots", () => {
    const winner = { ...stats, active: 1, backstab: 7 }
    const rows = fixture(pinSchedule).map((row, i) => {
      const { a, b, condition: c } = pinSchedule[i]!
      const win = a === "citadel-pin" && c.ordinal === 0
      const loss =
        (b === "relay" && c.ordinal === 0) ||
        (a === "flanker-pin" && c.ordinal === 1)
      return {
        ...row,
        center: null,
        result: win ? "W" : loss ? "L" : "D",
        a: win ? winner : stats,
        b: loss ? winner : stats,
      }
    })
    const report = analyzePins(rows.reverse())
    expect(report.matches).toBe(256)
    expect(report.transfer.total).toMatchObject({
      filtered: { wins: 8, draws: 80, losses: 8, points: 48 },
      open: { draws: 96, points: 48 },
      change: { better: 8, same: 80, worse: 8, pointDelta: 0 },
    })
    expect(report.strategy.citadel).toMatchObject({
      arena: { Smoke: { change: { pointDelta: 2 } } },
    })
    expect(report.strategy.flanker).toMatchObject({
      opponent: { warden: { change: { pointDelta: -1 } } },
    })
    expect(report.relay.total).toMatchObject({
      filtered: { wins: 8, points: 20, a: { active: 8 } },
      open: { draws: 32, points: 16 },
      change: { better: 8, same: 24, worse: 0, pointDelta: 4 },
    })
    expect(report.relay.start["top-second"]).toMatchObject({
      change: { better: 8 },
    })
    expect(() => analyzePins(rows.slice(1))).toThrow()
    for (const change of [
      { violations: 1 },
      { missing: true },
      { hashB: "different" },
      { center: undefined },
      { id: rows[1]!.id },
    ]) {
      expect(() =>
        analyzePins([{ ...rows[0], ...change }, ...rows.slice(1)]),
      ).toThrow()
    }
  })
  it("keeps the side-based counter outside the original comparison", () => {
    expect(sideSchedule).toHaveLength(8)
    expect(sideSchedule.every((t) => t.arena.name === "Standard Cross")).toBe(
      true,
    )
    const rows = fixture(sideSchedule).map((row) => ({
      ...row,
      center: null,
      result: "L",
      b: { ...stats, active: 1, backstab: 7 },
    }))
    expect(analyzeCounter(rows, "side").opponent).toMatchObject({
      relay: { strategy: "side-switch", total: { wins: 4 } },
      "relay-open": { strategy: "side-switch", total: { wins: 4 } },
    })
    expect(() => analyzeCross(rows)).toThrow()
  })
  it("pairs both Relay revisions at all four Standard Cross starts against every opponent", () => {
    expect(revision("relay").sourceHash).toBe(
      "a7ea73c0254764e5ab512308870f3ee2f9e0bc2dd9cb924fc02a0c98c8587b38",
    )
    const previous = extendedSchedule.filter(
      (t) => t.b === "relay" && t.arena.name === "Standard Cross",
    )
    expect(previous).toHaveLength(28)
    expect(crossSchedule.slice(0, 28)).toEqual(previous)
    expect(
      new Set(crossSchedule.map((t) => t.condition.conditionId)).size,
    ).toBe(80)
    expect(crossSchedule).toHaveLength(80)
    for (const b of relayVariants)
      for (const a of [
        ...extended.filter((k) => k !== "relay"),
        ...crossChallengers,
      ]) {
        const games = crossSchedule.filter((t) => t.a === a && t.b === b)
        expect(games.every((t) => t.arena.name === "Standard Cross")).toBe(true)
        expect(games.map((t) => t.condition.ordinal)).toEqual([0, 1, 2, 3])
      }
  })
  it("scores paired changes from Relay's side and isolates new opponents", () => {
    const rows = fixture(crossSchedule).map((row, i) => {
      const t = crossSchedule[i]!
      const win = t.b === "relay-open" && t.condition.ordinal === 0
      return {
        ...row,
        center: null,
        result: win ? "L" : "D",
        b: win ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    const result = analyzeCross(rows.reverse())
    expect(result.total).toMatchObject({
      relay: { points: 20 },
      open: { points: 25 },
      openMinusRelay: { better: 10, same: 30, worse: 0, pointDelta: 5 },
    })
    expect(result.roster).toMatchObject({
      original: { openMinusRelay: { better: 7 } },
      new: { openMinusRelay: { better: 3 } },
    })
    expect(result.start["top-second"]).toMatchObject({
      openMinusRelay: { better: 10 },
    })
    expect(result.opponent.pincer).toMatchObject({
      openMinusRelay: { better: 1 },
    })
    expect(() => analyzeCross(rows.slice(1))).toThrow()
    expect(() => analyzeCross([...rows, rows[0]])).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzeCross(rows)).toThrow("Runtime violation")
  })
  it("keeps the targeted Relay test separate from the balanced field", () => {
    const rows = fixture(counterSchedule).map((row) => ({
      ...row,
      center: null,
      result: "L",
      b: { ...stats, active: 1, backstab: 7 },
    }))
    expect(analyzeCounter(rows)).toMatchObject({
      matches: 16,
      opponent: {
        pincer: { strategy: "relay", total: { wins: 8 } },
        flanker: { arena: { Smoke: { wins: 4 } } },
      },
    })
    expect(() => analyzeField(rows)).toThrow()
  })
  it("isolates both recovery decisions on the same eight Press starts", () => {
    expect(isolationSchedule).toHaveLength(32)
    expect(isolationSchedule.slice(16)).toEqual(
      recoverySchedule.filter((t) => t.a === "press"),
    )
    const rows = fixture(isolationSchedule).map((row, i) => {
      const t = isolationSchedule[i]!
      expect(t.a).toBe("press")
      expect(t.measureRecovery).toBe(true)
      const win =
        t.b === "sentinel-v2" ||
        (t.b === "movement-only" && t.condition.ordinal === 2)
      return {
        ...row,
        center: null,
        recovery: { outward: 0, recovered: 0, lost: 0, pending: 0 },
        result: win ? "L" : "D",
        b: win ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    const result = analyzeIsolation(rows.reverse())
    expect(Object.keys(result.starts)).toHaveLength(8)
    expect(result.total).toMatchObject({
      original: { points: 4 },
      priorityOnly: { change: { same: 8 } },
      movementOnly: { change: { better: 2 } },
      both: { change: { better: 8 } },
      interactionPoints: 3,
    })
    expect(() => analyzeIsolation(rows.slice(1))).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzeIsolation(rows)).toThrow("Runtime violation")
  })
  it("schedules every unordered pair across both arenas and all four starts once", () => {
    expect(Object.values(styles).flat().sort()).toEqual([...field].sort())
    expect(fieldSchedule).toHaveLength(120)
    expect(
      new Set(extendedSchedule.map((t) => t.condition.conditionId)).size,
    ).toBe(224)
    for (const [i, a] of extended.entries())
      for (const b of extended.slice(i + 1))
        for (const arena of arenas) {
          expect(
            extendedSchedule
              .filter((t) => t.a === a && t.b === b && t.arena === arena)
              .map((t) => t.condition.ordinal),
          ).toEqual([0, 1, 2, 3])
        }
  })
  it("expands the round robin without replaying or reversing prior series", () => {
    expect(wideSchedule).toHaveLength(440)
    expect(wideSchedule.slice(0, 224)).toEqual(extendedSchedule)
    const prior = new Map(
      [...extendedSchedule, ...rivalSchedule].map((t) => [t.id, t]),
    )
    const reused = wideSchedule.filter((t) => prior.has(t.id))
    expect(reused).toHaveLength(248)
    for (const t of reused) expect(t).toEqual(prior.get(t.id))
    const starts = wideSchedule.map(({ a, b, arena, condition: c }) =>
      [
        ...[a, b].sort(),
        arena.id,
        c.bottomPlayerId,
        c.initialInitiativePlayerId,
      ].join("/"),
    )
    expect(new Set(starts).size).toBe(440)
    for (const k of wideField)
      expect(wideSchedule.filter((t) => t.a === k || t.b === k)).toHaveLength(
        80,
      )
  })
  it("keeps focal side and initiative consistent for every pair and trio in the wider field", () => {
    const rows = fixture(wideSchedule).map((row, i) => {
      const t = wideSchedule[i]!
      const win = t.condition.bottomPlayerId === player(t.a)
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: win ? "W" : "L",
        a: win ? winner : stats,
        b: win ? stats : winner,
      }
    })
    const report = analyzeField(rows.reverse(), "wide")
    expect(report.sideChoices.choices).toBe(14641)
    expect(report.total.strategies.vice!.total).toEqual({
      wins: 40,
      draws: 0,
      losses: 40,
    })
    const groups = report.groups!
    expect(groups.filter((g) => g.members.length === 2)).toHaveLength(55)
    expect(groups.filter((g) => g.members.length === 3)).toHaveLength(165)
    expect(groups.find((g) => g.name === "pressure")?.members).toEqual([
      "press",
      "pincer",
      "vice",
    ])
    for (const group of groups) {
      for (const mix of [group.fixed, group.arena, group.side]) {
        expect(mix.numerator).toBe(4 * mix.denominator)
        for (const part of Object.values(mix.parts)) {
          expect(
            Object.keys(part.focal).every((k) =>
              group.members.some((m) => m === k),
            ),
          ).toBe(true)
          expect(
            Object.keys(part.rivals).some((k) =>
              group.members.some((m) => m === k),
            ),
          ).toBe(false)
        }
      }
      expect(group.side.parts["Smoke/bottom"]!.lowerNumerator).toBe(2)
      expect(group.side.parts["Standard Cross/top"]!.upperNumerator).toBe(0)
    }
    expect(() => analyzeField(rows.slice(1), "wide")).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzeField(rows, "wide")).toThrow("Runtime violation")
  })
  it("finds a mixed response and excludes internal matches from newcomer guarantees", () => {
    const rows = fixture(wideSchedule).map((row, i) => {
      const { a, b } = wideSchedule[i]!
      const winner = { ...stats, active: 1, backstab: 7 }
      if (!newRivals.some((k) => k === a) || newRivals.some((k) => k === b))
        return { ...row, center: null }
      // Orbit always beats Anchor, Vice draws against everyone except Anchor.
      // The best mixture uses one part Orbit to two parts Vice.
      const outcome =
        a === "orbit" && b === "anchor"
          ? "W"
          : a === "vice" && b !== "anchor"
            ? "D"
            : "L"
      return {
        ...row,
        center: null,
        result: outcome,
        a: outcome === "W" ? winner : stats,
        b: outcome === "L" ? winner : stats,
      }
    })
    const report = analyzeField(rows, "wide")
    const group = report.groups!.find((g) => g.name === "newcomers")!
    expect(group.fixed.parts.both).toMatchObject({
      focal: { orbit: 1, vice: 2 },
      denominator: 3,
    })
    for (const g of [group.fixed, group.arena, group.side])
      expect([g.numerator, g.denominator]).toEqual([8, 3])
  })
  it("keeps the extra pin rivals out of standings and checks only groups with complete coverage", () => {
    expect(wideCheckSchedule.slice(0, 440)).toEqual(wideSchedule)
    expect(wideCheckSchedule).toHaveLength(536)
    const prior = new Set([...wideSchedule, ...rivalSchedule].map((t) => t.id))
    expect(wideCheckSchedule.filter((t) => !prior.has(t.id))).toHaveLength(24)
    const rows = fixture(wideCheckSchedule).map((row, i) => {
      const extra = checkRivals.some((key) => key === wideCheckSchedule[i]!.a)
      return {
        ...row,
        center: null,
        result: extra ? "W" : "D",
        a: extra ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    const report = analyzeWideCheck(rows.reverse())
    expect(report.groups).toHaveLength(10)
    for (const g of report.groups) {
      expect(g.members.every((k) => checkTargets.some((t) => t === k))).toBe(
        true,
      )
      for (const bound of [g.fixed, g.arena, g.side])
        expect(bound.numerator).toBe(0)
    }
    expect(() => analyzeField(rows, "wide")).toThrow()
    expect(() => analyzeWideCheck(rows.slice(1))).toThrow()
  })
  it("reports counters from either slot and excludes teammates from style scores", () => {
    const rows = fixture(fieldSchedule).map((row, i) => {
      const trial = fieldSchedule[i]!
      const win = trial.arena === arenas[0]
      return {
        ...row,
        center: null,
        result: win ? "W" : "D",
        a: win ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    const { total, arena } = analyzeField(rows.reverse())
    expect(total.strategies.citadel).toMatchObject({
      beatsAll: true,
      total: { wins: 20, draws: 20, losses: 0 },
    })
    expect(total.strategies.pincer).toMatchObject({
      beatsAll: false,
      total: { losses: 20, draws: 20 },
      against: { citadel: { losses: 4 } },
    })
    expect(total.strategies.pincer!.counters).toHaveLength(5)
    expect(total.styles.position).toMatchObject({
      total: { wins: 24, draws: 32, losses: 8 },
      against: { pursuit: { wins: 12, draws: 16, losses: 4 } },
    })
    expect(total.mixtures.position).toMatchObject({ beatsAll: true })
    expect(arena["Standard Cross"]!.mixtures.position).toMatchObject({
      beatsAll: false,
      avoidsLoss: true,
    })
    expect(arena["Standard Cross"]!.strategies.citadel!.ties).toHaveLength(5)
    expect(() => analyzeField(rows.slice(1))).toThrow()
    expect(() => analyzeField([...rows, rows[0]])).toThrow()
    rows[0]!.violations = 1
    expect(() => analyzeField(rows)).toThrow("Runtime violation")
  })
  it("tests every mix against the challengers without weighting them as third style members", () => {
    expect(extendedSchedule).toHaveLength(224)
    expect(extendedSchedule.slice(0, 120)).toEqual(fieldSchedule)
    const rows = fixture(extendedSchedule).map((row, i) => {
      const win = extendedSchedule[i]!.b === "relay"
      return {
        ...row,
        center: null,
        result: win ? "L" : "D",
        b: win ? { ...stats, active: 1, backstab: 7 } : stats,
      }
    })
    const baseline = analyzeField(rows.slice(0, 120)).total
    const { total } = analyzeField(rows, "extended")
    expect(total.styles).toEqual(baseline.styles)
    expect(total.strategies.relay).toMatchObject({
      beatsAll: true,
      total: { wins: 56 },
    })
    for (const mix of Object.values(total.mixtures)) {
      expect(mix).toMatchObject({
        avoidsLoss: false,
        worstOpponents: ["relay"],
      })
    }
    expect(() => analyzeField(rows.slice(0, 120), "extended")).toThrow()
  })
  it("finds a distinct counter for every arena choice even when all fixed series tie", () => {
    // On Smoke A wins by two except that the first loses to the last.
    // On Standard Cross all results reverse. Each arena has a cycle.
    const rows = fixture(fieldSchedule).map((row, i) => {
      const t = fieldSchedule[i]!
      const reverse =
        (t.a === "citadel" && t.b === "pincer") !== (t.arena === arenas[1])
      const win = (t.condition.ordinal !== 0) !== reverse
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: win ? "W" : "L",
        a: win ? winner : stats,
        b: win ? stats : winner,
      }
    })
    const result = analyzeField(rows)
    expect(result.total.strategies.citadel!.ties).toHaveLength(5)
    expect(result.arenaChoices).toMatchObject({
      choices: 36,
      bestFloor: -4,
      everyChoiceHasCounter: true,
    })
    expect(result.arenaChoices.byArena.Smoke!.choices[0]!.opponents).toEqual([
      "pincer",
    ])
  })
  it("finds the exact best fixed mix, including tied and incompatible constraints", () => {
    const solve = (offset: number) =>
      bestMix([
        { opponent: "one", first: 2 + offset, second: -1 + offset },
        { opponent: "two", first: -4 + offset, second: 2 + offset },
        { opponent: "three", first: 3, second: 3 },
      ])
    const tie = solve(0)
    expect(tie.firstWeight * 3).toBe(tie.denominator)
    expect(tie).toMatchObject({
      avoidsLoss: true,
      beatsAll: false,
      worstOpponents: ["one", "two"],
    })
    expect(solve(-1).avoidsLoss).toBe(false)
    expect(solve(1).beatsAll).toBe(true)
    expect(bestMix([{ opponent: "one", first: -3, second: -1 }])).toMatchObject(
      { firstWeight: 0, avoidsLoss: false },
    )
  })
  it("reproduces the eight-Strategy bounds from aggregate wins", () => {
    // Bottom wins out of two, in extended order. Top wins the rest.
    // Assign split results in artificial initiative order for this test.
    const smoke = [
      "-1101000",
      "1-101112",
      "10-00200",
      "101-2000",
      "2111-020",
      "22222-00",
      "102200-0",
      "2022122-",
    ]
    const cross = [
      "-0111010",
      "1-120220",
      "21-20011",
      "121-2011",
      "2221-200",
      "21222-22",
      "212211-0",
      "1222122-",
    ]
    const rows = fixture(extendedSchedule).map((row, i) => {
      const t = extendedSchedule[i]!
      const scores = t.arena === arenas[0] ? smoke : cross
      const a = extended.findIndex((k) => k === t.a)
      const b = extended.findIndex((k) => k === t.b)
      const fromBottom = t.condition.ordinal < 2
      const wins = Number(fromBottom ? scores[a]![b] : scores[b]![a])
      const win = t.condition.ordinal % 2 < wins === fromBottom
      const winner = { ...stats, active: 1, backstab: 7 }
      return {
        ...row,
        center: null,
        result: win ? "W" : "L",
        a: win ? winner : stats,
        b: win ? stats : winner,
      }
    })
    const { arenaChoices, total, arena, sideChoices } = analyzeField(
      rows,
      "extended",
    )
    expect(sideChoices).toMatchObject({
      choices: 4096,
      everyChoiceHasCounter: true,
      countsByMinimumNetWins: { "-8": 3072, "-6": 1024 },
    })
    expect(total.strategies.relay).toMatchObject({
      total: { wins: 45 },
      counters: [],
      ties: ["flanker"],
    })
    expect(arenaChoices).toMatchObject({
      choices: 64,
      everyChoiceHasCounter: true,
      bestFloor: -2,
    })
    const margins = Object.fromEntries(
      Object.entries(arenaChoices.styleFloors).map(([k, v]) => [
        k,
        v.minimumNetWinsNumerator / v.denominator,
      ]),
    )
    expect(margins).toEqual({ position: -8, pursuit: -4, pressure: -16 / 3 })
    // Additional sensitivity check only. Allow the counter to choose
    // either member too, assigning equal points in an unplayed mirror.
    const bounds = extended.flatMap((a, i) =>
      extended.slice(i + 1).map((b) => {
        return Object.values(arena).reduce((sum, split) => {
          const net = (key: string, opponent: string) => {
            if (key === opponent) return 0
            const s = split.strategies[key]!.against[opponent]!
            return s.wins - s.losses
          }
          const mix = bestMix(
            extended.map((opponent) => ({
              opponent,
              first: net(a, opponent),
              second: net(b, opponent),
            })),
          )
          return sum + mix.minimumNetWinsNumerator / mix.denominator
        }, 0)
      }),
    )
    expect(bounds).toHaveLength(28)
    expect(Math.max(...bounds)).toBeCloseTo(-0.8)
  })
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
