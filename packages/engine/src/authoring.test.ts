import { expect, it } from "vitest"
import {
  parseAuthorResult,
  AuthorCommanderSchema,
  CoveredAuthorBrainSchema,
  CANONICAL_ARENA_CATALOG_V1_37,
  StrategyInputV119Schema,
  SoldierBrainInputV119Schema,
} from "@cowards/spec"
import { runUnrankedMatchV119 } from "./unranked-match.js"
import { MATCH_KERNEL } from "./kernel/driver.js"
import { createStrategyInputV119, selectionFacts } from "./runtime-inputs.js"
import { createActivationSlots } from "./activation.js"

const setup = {
  matchId: "practice",
  seed: "clock",
  bottomPlayerId: "a",
  topPlayerId: "b",
  initialInitiativePlayerId: "a",
  arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:smoke:v1",
  )!,
  bottomStrategyRevisionId: "rev:author-v1:relative-v1:a",
  topStrategyRevisionId: "rev:author-v1:relative-v1:b",
  recordPracticeSelection: true,
}
it("predicts the scheduler for either initiative, every quota and unequal survivors", () => {
  const initial = MATCH_KERNEL.createMachineV119(setup).state
  for (const first of ["a", "b"])
    for (const round of [1, 2, 3, 4] as const)
      for (let a = 1; a <= 5; a++)
        for (let b = 1; b <= 5; b++) {
          const state = {
            ...initial,
            initiativePlayerId: first,
            roundNumber: round,
            activationCount: round,
            soldiers: initial.soldiers.map((s, i) =>
              i % 8 < (s.ownerPlayerId === "a" ? a : b)
                ? s
                : { ...s, status: "STONE" as const },
            ),
          }
          const slots = createActivationSlots(
            state,
            new Map(),
            first,
            first === "a" ? "b" : "a",
          )
          for (const id of ["a", "b"]) {
            const facts = selectionFacts(createStrategyInputV119(state, id))
            const counts = { you: 0, enemy: 0 }
            expect(facts.activationSchedule).toEqual(
              slots.map((s) => {
                const team = s.actingPlayerId === id ? "you" : "enemy"
                return { team, slot: ++counts[team] }
              }),
            )
            expect(facts.requiredActivations).toBe(counts.you)
          }
        }
})
it.each(["a", "b"])(
  "delivers a clock to automatic slots from both seats across contraction, initiative %s",
  (initialInitiativePlayerId) => {
    const calls: unknown[] = [],
      rounds: unknown[] = []
    const run = runUnrankedMatchV119({
      ...setup,
      initialInitiativePlayerId,
      runtime: {
        selectActivations(i) {
          rounds.push(i)
          return {
            ok: true,
            value: { activationOrders: [], strategyMemory: null },
          }
        },
        runSoldierBrain(i) {
          calls.push(i)
          return {
            ok: true,
            value: {
              action: {
                type: i.cycleIndex < 2 ? "MOVE" : "TURN",
                direction: "UP",
              },
              soldierMemory: null,
            },
          }
        },
      },
    })
    expect(run.kind).toBe("completed")
    const commanders = rounds.map((r) => AuthorCommanderSchema.parse(r))
    const inputs = calls.map((i) => CoveredAuthorBrainSchema.parse(i))
    for (const side of ["a", "b"]) {
      const own = inputs.filter((i) => i.self.ownerPlayerId === side)
      expect(
        own.some((c) => c.phaseNumber === 2 && c.boardBounds.minX === 1),
      ).toBe(true)
      expect(own.some((c) => c.cycleIndex === 11)).toBe(true)
      for (const c of own) {
        expect(c.cyclesRemaining).toBe(12 - c.cycleIndex)
        expect(c.contractsAfterRound).toBe(c.roundNumber === 4)
        expect(c).not.toHaveProperty("objective")
        const commander = commanders.find(
          (r) =>
            r.mySoldiers[0]!.ownerPlayerId === side &&
            r.phaseNumber === c.phaseNumber &&
            r.roundNumber === c.roundNumber,
        )!
        expect(c.boardBounds).toEqual(commander.board.bounds)
      }
    }
  },
)
it("keeps unmarked callbacks strict in a mixed Match", () => {
  const inputs: unknown[] = [],
    brains: unknown[] = []
  runUnrankedMatchV119({
    ...setup,
    topStrategyRevisionId: "rev:relative-v1:classic",
    runtime: {
      selectActivations(i) {
        inputs.push(i)
        return {
          ok: true,
          value: { activationOrders: [], strategyMemory: null },
        }
      },
      runSoldierBrain(i) {
        brains.push(i)
        return {
          ok: true,
          value: { action: { type: "TURN_TO_STONE" }, soldierMemory: null },
        }
      },
    },
  })
  expect(
    inputs.slice(0, 2).map((i) => StrategyInputV119Schema.safeParse(i).success),
  ).toEqual([false, true])
  expect(
    brains
      .slice(0, 2)
      .map((i) => SoldierBrainInputV119Schema.safeParse(i).success),
  ).toEqual([false, true])
})
it("charges retained temporary memory against exactly 2048 UTF-8 bytes", () => {
  const check = (s: unknown, prior: string | null, ...temp: unknown[]) =>
    parseAuthorResult(
      {
        action: { type: "TURN", direction: "LEFT" },
        soldierMemory: s,
        ...(temp.length ? { activationMemory: temp[0] } : {}),
      },
      prior,
    )
  const full = "é".repeat(1023)
  expect(check(full, null).success).toBe(true)
  expect(check(full, "", null).success).toBe(true)
  expect(check(full, "").success).toBe(false)
  expect(check(full.slice(1), "").success).toBe(true)
  expect(check(full.slice(1) + "a", null, "").success).toBe(false)
  expect(check(0, null, Infinity).success).toBe(false)
  for (const v of [false, 0, "", null])
    expect(check(0, "old", v).data?.activationMemory).toEqual(v)
})
it("remembers a blocked MOVE despite displacement and isolates the successful pusher's memory", () => {
  const calls: ReturnType<typeof CoveredAuthorBrainSchema.parse>[] = []
  const run = runUnrankedMatchV119({
    ...setup,
    runtime: {
      selectActivations(i) {
        return {
          ok: true,
          value: {
            activationOrders:
              i.roundNumber === 1 ? [{ soldierId: i.mySoldiers[7]!.id }] : [],
            strategyMemory: null,
          },
        }
      },
      runSoldierBrain(raw) {
        const i = CoveredAuthorBrainSchema.parse(raw)
        calls.push(i)
        const test = i.roundNumber === 2 && i.self.ownerPlayerId === "a"
        const first = i.self.id.endsWith("-1")
        return {
          ok: true,
          value: {
            action: !test
              ? { type: "TURN_TO_STONE" }
              : i.cycleIndex === 0
                ? { type: "MOVE", direction: first ? "RIGHT" : "LEFT" }
                : { type: "TURN", direction: "UP" },
            soldierMemory: i.cycleIndex,
            ...(i.cycleIndex === 0
              ? { activationMemory: first ? false : 0 }
              : i.cycleIndex === 2
                ? { activationMemory: null }
                : {}),
          },
        }
      },
    },
  })
  expect(run.kind).toBe("completed")
  const round = calls.filter(
    (i) => i.roundNumber === 2 && i.self.ownerPlayerId === "a",
  )
  expect(round[2]).toMatchObject({
    lastAction: {
      action: { type: "MOVE", direction: "RIGHT" },
      result: "BLOCKED",
    },
    activationMemory: false,
    self: { position: { x: 1 }, lastSuccessfulMoveDirection: null },
    hasAdvancedThisActivation: false,
  })
  expect(round[3]).toMatchObject({
    lastAction: {
      action: { type: "MOVE", direction: "LEFT" },
      result: "PUSHED",
    },
    activationMemory: 0,
    self: { position: { x: 2 }, lastSuccessfulMoveDirection: "LEFT" },
    hasAdvancedThisActivation: true,
  })
  expect(round.slice(4, 8).map((i) => i.activationMemory)).toEqual([
    false,
    0,
    null,
    null,
  ])
  expect(calls.some((i) => i.roundNumber === 3 && i.soldierMemory === 11)).toBe(
    true,
  )
  for (const c of calls.filter((i) => i.cycleIndex === 0))
    expect(c).toMatchObject({ activationMemory: null, lastAction: null })
})
it("lowers WAIT to same-facing TURN through exhaustion, reversal and Backstab", () => {
  function play(wait: boolean) {
    const run = runUnrankedMatchV119({
      ...setup,
      runtime: {
        selectActivations() {
          return {
            ok: true,
            value: { activationOrders: [], strategyMemory: null },
          }
        },
        runSoldierBrain(i) {
          const hold = wait
            ? { type: "WAIT" as const }
            : { type: "TURN" as const, direction: i.self.facing! }
          const n = i.cycleIndex
          const action = i.self.id.endsWith("-1")
            ? n < 5
              ? { type: "MOVE" as const, direction: "UP" as const }
              : n === 6
                ? { type: "TURN" as const, direction: "DOWN" as const }
                : hold
            : i.self.id.endsWith("-2") && n !== 1
              ? {
                  type: "MOVE" as const,
                  direction: n === 0 ? ("UP" as const) : ("DOWN" as const),
                }
              : hold
          return { ok: true, value: { action, soldierMemory: null } }
        },
      },
    })
    if (run.kind !== "completed") throw Error("failed")
    return {
      state: run.result.state,
      events: run.result.events.map(({ type, payload, context }) => ({
        type,
        payload,
        context,
      })),
    }
  }
  const actual = play(true)
  expect(actual).toEqual(play(false))
  for (const reason of ["NO_ADVANCE", '"advanceCredit":false', "BACKSTAB"])
    expect(JSON.stringify(actual.events)).toContain(reason)
  expect(
    parseAuthorResult(
      { action: { type: "WAIT", direction: "UP" }, soldierMemory: null },
      null,
    ).success,
  ).toBe(false)
}, 15000)

it("reports physical success independently of sticky credit across Activations", () => {
  const seen: ReturnType<typeof CoveredAuthorBrainSchema.parse>[] = []
  runUnrankedMatchV119({
    ...setup,
    runtime: {
      selectActivations: () => ({
        ok: true,
        value: { activationOrders: [], strategyMemory: null },
      }),
      runSoldierBrain(i) {
        const call = CoveredAuthorBrainSchema.parse(i)
        if (call.self.id === "bottom-soldier-1") seen.push(call)
        // The first step earns credit, then both teams patrol the same two squares.
        return {
          ok: true,
          value: {
            action:
              call.phaseNumber === 1 && call.roundNumber <= 2
                ? { type: "MOVE", direction: i.cycleIndex % 2 ? "DOWN" : "UP" }
                : { type: "TURN_TO_STONE" },
            soldierMemory: null,
          },
        }
      },
    },
  })
  expect(seen).toHaveLength(24)
  expect(seen.slice(1, 12).every((i) => i.hasAdvancedThisActivation)).toBe(true)
  expect(seen.slice(12).every((i) => !i.hasAdvancedThisActivation)).toBe(true)
  expect(seen.slice(13).every((i) => i.lastAction?.result === "ADVANCED")).toBe(
    true,
  )
})
