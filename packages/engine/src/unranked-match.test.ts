import { CANONICAL_ARENA_CATALOG_V1_37 } from "@cowards/spec"
import { describe, expect, it } from "vitest"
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
