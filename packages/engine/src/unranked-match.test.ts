import {
  CANONICAL_ARENA_CATALOG_V1_37,
  parseRetainedSelection,
  type StrategyResult,
} from "@cowards/spec"
import { describe, expect, it } from "vitest"
import { projectMatchMachineForHash } from "./kernel/validate.js"
import { MATCH_KERNEL } from "./kernel/driver.js"
import type { StrategyRuntime } from "./types.js"
import { runUnrankedMatchV119 } from "./unranked-match.js"

const input = {
  matchId: "practice",
  seed: "practice-seed",
  arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.status === "active",
  )!,
  bottomPlayerId: "bottom",
  topPlayerId: "top",
  bottomStrategyRevisionId: "bottom-rev",
  topStrategyRevisionId: "top-rev",
  initialInitiativePlayerId: "top",
  runtime: {
    selectActivations: ({ mySoldiers, activationCount }) => ({
      ok: true,
      value: {
        activationOrders: mySoldiers
          .filter((s) => s.status === "ACTIVE")
          .slice(0, activationCount)
          .map((s) => ({ soldierId: s.id })),
        strategyMemory: {},
      },
    }),
    runSoldierBrain: () => ({
      ok: true,
      value: { action: { type: "TURN_TO_STONE" }, soldierMemory: {} },
    }),
  } satisfies StrategyRuntime,
}

describe("local unranked Match", () => {
  it("preserves full v1.19 recorder material and ignores caller phase overrides", () => {
    const extra = { ...input, maxPhases: 0 }
    const execution = runUnrankedMatchV119(extra)
    expect(execution.kind).toBe("completed")
    expect(execution).toEqual(MATCH_KERNEL.runMatchV119(input))
    if (execution.kind === "completed") {
      expect(
        execution.recorderMaterial.initialState.initialInitiativePlayerId,
      ).toBe("top")
      expect(execution.result.state.outcome).toBeDefined()
    }
  })

  it("keeps request history in Unicode code point order for short and long Matches", () => {
    const machine = MATCH_KERNEL.createMachineV119(input)
    const ids = Array.from(
      { length: 500 },
      (_, i) => "effect:v1.19:" + String(500 - i).padStart(64, "0"),
    )
    const ordered = (consumedRequestIds: string[]) =>
      projectMatchMachineForHash({ ...machine, consumedRequestIds })
        .consumedRequestIds
    expect(ordered(ids)).toEqual([...ids].reverse())
    expect(ordered(["😀", "\ue000", "a"])).toEqual(["a", "\ue000", "😀"])
  })
  it("leaves a failed runtime attempt unscored", () => {
    const execution = runUnrankedMatchV119({
      ...input,
      runtime: {
        ...input.runtime,
        selectActivations: () => {
          throw new Error("unavailable")
        },
      },
    })
    expect(execution).toMatchObject({
      kind: "failure",
      failure: { classification: "system_failure" },
      transitions: [],
      unchangedState: MATCH_KERNEL.createMachineV119(input).initialState,
    })
  })
})

const structured = {
  ...input,
  bottomStrategyRevisionId:
    "strategy-revision:workshop:typescript:structured-v1:" + "1".repeat(64),
  topStrategyRevisionId:
    "strategy-revision:workshop:typescript:structured-v1:" + "2".repeat(64),
}

describe("mandatory local Activations", () => {
  it.each([input, structured])(
    "fills empty selections on both sides, including the last two survivors ($bottomStrategyRevisionId)",
    (setup) => {
      const run = runUnrankedMatchV119({
        ...setup,
        runtime: {
          ...input.runtime,
          selectActivations: () => ({
            ok: true,
            value: { activationOrders: [], strategyMemory: {} },
          }),
        },
      })
      if (run.kind !== "completed") throw new Error("Match failed")
      for (const side of ["bottom", "top"]) {
        const rounds: string[][] = []
        for (const e of run.result.events) {
          if (e.type === "ROUND_STARTED") rounds.push([])
          if (
            e.type === "ACTIVATION_STARTED" &&
            e.context?.actingPlayerId === side
          )
            rounds.at(-1)!.push(e.context.soldierId!)
        }
        expect(rounds).toEqual(
          [[1], [2, 3], [4, 5, 6], [7, 8]].map((ids) =>
            ids.map((n) => side + "-soldier-" + n),
          ),
        )
      }
      expect(
        run.result.events.some((e) => e.type === "RUNTIME_VIOLATION"),
      ).toBe(false)
    },
  )

  it("keeps priority and objectives, skipping already chosen and inactive Soldiers", () => {
    const point = { targetX: 5, targetY: 5, signal: 3 }
    const calls: unknown[] = []
    const run = runUnrankedMatchV119({
      ...structured,
      runtime: {
        selectActivations({ mySoldiers, roundNumber }) {
          const active = mySoldiers.filter((s) => s.status === "ACTIVE")
          const chosen = roundNumber === 3 ? [active[2]!, active[0]!] : []
          return {
            ok: true,
            value: {
              activationOrders: chosen.map((s) => ({
                soldierId: s.id,
                objective: point,
              })),
              strategyMemory: {},
            },
          }
        },
        runSoldierBrain(i) {
          if (i.self.ownerPlayerId === "bottom")
            calls.push([i.self.id, i.objective])
          return input.runtime.runSoldierBrain()
        },
      },
    })
    expect(run.kind).toBe("completed")
    expect(calls.slice(3, 6)).toEqual([
      ["bottom-soldier-6", point],
      ["bottom-soldier-4", point],
      ["bottom-soldier-5", undefined],
    ])
  })

  it("still activates after a player violation and applies no-Advance cleanup", () => {
    const run = runUnrankedMatchV119({
      ...input,
      runtime: {
        selectActivations: () => ({
          ok: true,
          value: {
            activationOrders: [{ soldierId: "missing" }],
            strategyMemory: {},
          },
        }),
        runSoldierBrain: () => ({
          ok: true,
          value: {
            action: { type: "TURN", direction: "RIGHT" },
            soldierMemory: {},
          },
        }),
      },
    })
    if (run.kind !== "completed") throw new Error("Match failed")
    expect(run.result.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "RUNTIME_VIOLATION" }),
        expect.objectContaining({
          type: "SOLDIER_STONED",
          payload: { soldierId: "bottom-soldier-1", reason: "NO_ADVANCE" },
        }),
      ]),
    )
  })
})

describe("Structured orders", () => {
  const bounds = { minX: 2, maxX: 7, minY: 3, maxY: 8 }
  const parse = (objective: unknown, extra = {}) =>
    parseRetainedSelection(
      {
        activationOrders: [{ soldierId: "a", objective, ...extra }, null],
        strategyMemory: null,
      },
      1,
      "structured-v1",
      bounds,
    )
  const point = { targetX: 2, targetY: 8, signal: 0 }
  it("uses both inclusive axis limits and keeps omission distinct from zero", () => {
    for (let signal = 0; signal <= 15; signal++) {
      for (const targetX of [2, 7])
        for (const targetY of [3, 8])
          expect(parse({ targetX, targetY, signal }).success).toBe(true)
    }
    expect(
      parseRetainedSelection(
        { activationOrders: [{ soldierId: "a" }, false], strategyMemory: {} },
        1,
        "structured-v1",
        bounds,
      ).data?.activationOrders,
    ).toEqual([{ soldierId: "a" }])
    expect(parse(point, { extra: true }).success).toBe(false)
    for (const value of [
      undefined,
      null,
      [],
      true,
      "",
      {},
      { targetX: 2, targetY: 3 },
      { ...point, extra: 1 },
      JSON.parse('{"targetX":2,"targetY":8,"signal":1,"__proto__":3}'),
    ])
      expect(parse(value).success).toBe(false)
    for (const [key, invalid] of Object.entries({
      targetX: [1, 8, 2.5],
      targetY: [2, 9, 3.2],
      signal: [-1, 16, 1.5],
    })) {
      for (const bad of [...invalid, false, "3", null, {}, [3]])
        expect(parse({ ...point, [key]: bad }).success).toBe(false)
    }
  })
  it("rejects mismatched immutable contracts", () => {
    expect(() =>
      runUnrankedMatchV119({ ...structured, topStrategyRevisionId: "old" }),
    ).toThrow(/same order/)
  })
  it("uses the current board even when bypassing the adapter", () => {
    const seen = new Set<number>()
    const run = runUnrankedMatchV119({
      ...structured,
      runtime: {
        selectActivations(i) {
          seen.add(i.board.bounds.minX)
          return {
            ok: true,
            value: {
              activationOrders: [
                {
                  soldierId: i.mySoldiers.find((s) => s.status === "ACTIVE")!
                    .id,
                  objective: { targetX: 0, targetY: 0, signal: 15 },
                },
              ],
              strategyMemory: {},
            },
          }
        },
        runSoldierBrain(i) {
          return {
            ok: true,
            value: {
              action: {
                type: i.cycleIndex === 0 ? "MOVE" : "TURN",
                direction: i.self.facing!,
              },
              soldierMemory: {},
            },
          }
        },
      },
    })
    expect(run.kind).toBe("completed")
    expect(seen.size).toBeGreaterThan(1)
    if (run.kind === "completed")
      expect(
        run.result.events.some((e) => e.type === "RUNTIME_VIOLATION"),
      ).toBe(true)
  })
  it("detaches the same canonical order each Cycle and separates both memories", () => {
    const keys: string[] = []
    const run = () =>
      runUnrankedMatchV119({
        ...structured,
        runtime: {
          selectActivations(i) {
            const soldier = i.mySoldiers.find((s) => s.status === "ACTIVE")!
            const objective = {
              signal: -0,
              targetY: soldier.position!.y,
              targetX: -0,
            }
            return {
              ok: true,
              value: {
                activationOrders: [
                  { soldierId: soldier.id, objective },
                  ...Array(i.activationCount - 1)
                    .fill(null)
                    .map((_, k) => ({
                      soldierId: i.mySoldiers.filter(
                        (s) => s.status === "ACTIVE",
                      )[k + 1]?.id,
                    }))
                    .filter((o) => o.soldierId),
                  ...(i.mySoldiers.filter((s) => s.status === "ACTIVE")
                    .length >= i.activationCount
                    ? [null]
                    : []),
                ],
                strategyMemory: { secret: 1 },
              } as unknown as StrategyResult,
            }
          },
          runSoldierBrain(i) {
            if (i.objective) {
              keys.push(JSON.stringify(Object.keys(i.objective)))
              expect(Object.is((i.objective as typeof point).signal, 0)).toBe(
                true,
              )
              expect((i.objective as typeof point).targetX).toBe(0)
              ;(i.objective as typeof point).targetX = 77
            }
            expect(i.soldierMemory).not.toHaveProperty("secret")
            return {
              ok: true,
              value: {
                action:
                  i.cycleIndex === 0
                    ? { type: "TURN", direction: i.self.facing! }
                    : { type: "TURN_TO_STONE" },
                soldierMemory: { cycle: 1 },
              },
            }
          },
        },
      })
    const first = run()
    expect(first.kind).toBe("completed")
    expect(keys.length).toBeGreaterThanOrEqual(4)
    expect([...new Set(keys)]).toEqual(['["targetX","targetY","signal"]'])
    expect(run()).toEqual(first)
    if (first.kind === "completed")
      expect(
        first.result.events.some((e) => e.type === "RUNTIME_VIOLATION"),
      ).toBe(false)
  })
})
