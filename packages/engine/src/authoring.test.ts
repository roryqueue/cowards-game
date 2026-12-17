import { expect, it } from "vitest"
import {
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
