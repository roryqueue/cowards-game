import { expect, test } from "vitest"
import {
  createInitialGameState,
  createSoldierBrainInputV119,
} from "@cowards/engine"
import { buildStrategyRevision } from "@cowards/runtime-js"
import {
  createSelectedCurrentRuntimeFromRevisionV119,
  openPracticeContainer,
} from "@cowards/runtime-js/worker"
import { arenas } from "../design.js"
import { withLocalFallback } from "./fallback.mjs"
import { roster } from "./roster.mjs"
import { digest } from "./schedule.mjs"

const original = roster("structured-v1").scout
const revised = withLocalFallback(original)

test("the retest freezes the Commander and changes only Structured Scout", () => {
  expect(revised.split("soldierBrain(")[0]).toBe(
    original.split("soldierBrain(")[0],
  )
  expect(digest(revised)).toBe(
    "c093d948211e30ad347eb1dfdd097bff2b77ac46ba4dbf2a5833d048a7b75cbb",
  )
  expect(() => withLocalFallback(revised)).toThrow()
})

test.runIf(process.env.BALANCE_DOCKER === "1")(
  "a visible teammate can change navigation without overriding a Backstab opportunity",
  () => {
    // Reduced position inspired by #560. No private recordings required.
    const { id, name, initialBounds, terrainStones } = arenas.find(
      (a) => a.id === "arena:smoke:v1",
    )!
    const state = createInitialGameState({
      matchId: "match:fallback",
      seed: "seed:fallback",
      arenaVariant: { id, name, initialBounds, terrainStones },
      bottomPlayerId: "player:bottom",
      topPlayerId: "player:top",
      bottomStrategyRevisionId: "revision:bottom",
      topStrategyRevisionId: "revision:top",
    })
    const self = state.soldiers[0]!,
      friend = state.soldiers[1]!,
      enemy = state.soldiers[8]!
    self.position = { x: 6, y: 4 }
    self.facing = self.lastSuccessfulMoveDirection = "DOWN"
    friend.position = { x: 5, y: 5 }
    friend.facing = "DOWN"
    state.terrainStones.push({ x: 6, y: 5 })
    const container = openPracticeContainer()
    try {
      for (const source of [original, revised]) {
        const revision = buildStrategyRevision({
          source,
          strategyId: "strategy:balance:scout",
        })
        const runtime = createSelectedCurrentRuntimeFromRevisionV119(revision, {
          adapter: container.adapter,
          timeoutMs: revision.runtime.limits.timeoutMs,
        })
        function choose(targetX = 5, targetY = 5) {
          const decision = runtime.runSoldierBrain(
            createSoldierBrainInputV119(state, self.id, 5, true, {
              targetX,
              targetY,
              signal: 0,
            }),
          )
          if (!decision.ok) throw Error(decision.violation.message)
          return decision.value.action
        }
        expect(choose()).toEqual(
          source === original
            ? { type: "TURN", direction: "UP" }
            : { type: "MOVE", direction: "LEFT" },
        )
        // Keep the primary target when it is empty or beyond the grid.
        for (const x of [5, 2])
          expect(choose(x, 4)).toEqual({ type: "MOVE", direction: "LEFT" })
        expect(choose(6, 4)).toEqual({ type: "TURN", direction: "UP" })
        const position = enemy.position
        enemy.position = { x: 8, y: 4 }
        enemy.facing = "RIGHT"
        expect(choose()).toEqual({ type: "MOVE", direction: "RIGHT" })
        enemy.position = position
      }
    } finally {
      container.close()
    }
  },
  30000,
)
