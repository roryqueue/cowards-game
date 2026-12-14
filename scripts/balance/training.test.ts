import { it, expect } from "vitest"
import { buildStrategyRevision } from "@cowards/runtime-js"
import { openPracticeContainer } from "@cowards/runtime-js/worker"
import {
  createInitialGameState,
  createSoldierBrainInput,
  resolveMove,
} from "@cowards/engine"
import { SoldierBrainResultSchema, type JsonValue } from "@cowards/spec"
import {
  trainedStrategy,
  soldierTrainingSource,
} from "../../packages/persistence/src/soldier-training.js"
import { arenas } from "./design.js"

for (const style of ["cautious", "reckless"] as const) {
  const revision = buildStrategyRevision({ source: trainedStrategy(style) })
  it(style + " embeds an editable copy of the library", () => {
    expect(revision.validation.valid).toBe(true)
    expect(revision.source).toContain(soldierTrainingSource)
  })
  it.runIf(process.env.BALANCE_DOCKER === "1")(
    style + " makes decisions from fresh local views in isolation",
    () => {
      const container = openPracticeContainer()
      try {
        const { id, name, initialBounds, terrainStones } = arenas.find(
          (a) => a.id === "arena:smoke:v1",
        )!
        const state = createInitialGameState({
          matchId: "match:training",
          seed: "seed:training",
          arenaVariant: { id, name, initialBounds, terrainStones },
          bottomPlayerId: "player:bottom",
          topPlayerId: "player:top",
          bottomStrategyRevisionId: "revision:bottom",
          topStrategyRevisionId: "revision:top",
        })
        const [self, ally] = [state.soldiers[0]!, state.soldiers[1]!]
        const enemy = state.soldiers[8]!
        for (const s of state.soldiers) {
          if (s !== self) {
            s.position = null
            s.status = "FALLEN"
          }
        }
        function step(
          advanced = false,
          memory: JsonValue = null,
          cycle = 11,
          signal = 0,
        ) {
          self.soldierMemory = memory
          const input = createSoldierBrainInput(
            state,
            self.id,
            cycle,
            { targetX: 5, targetY: 5, signal },
            advanced,
            "strategy-runtime-abi-v1.19",
            "full-cover-v1",
          )
          const response = container.adapter.execute({
            source: Buffer.from(
              revision.metadata.sourceArtifact!.bytesBase64!,
              "base64",
            ).toString("utf8"),
            methodName: "soldierBrain",
            input,
            timeoutMs: revision.runtime.limits.timeoutMs,
            outputByteLimit: revision.runtime.limits.stdoutBytes,
          })
          if (!response.ok) throw Error(response.violation.message)
          const result = SoldierBrainResultSchema.parse(response.value)
          if (result.action.type === "MOVE") {
            const { events } = resolveMove(
              state,
              self.id,
              result.action.direction,
            )
            expect(events.map((e) => e.type)).not.toContain("SOLDIER_FELL")
            expect(events.map((e) => e.type)).not.toContain("MOVE_BLOCKED")
          }
          return result
        }
        for (const [x, y, facing] of [
          [0, 5, "LEFT"],
          [11, 5, "RIGHT"],
          [5, 0, "UP"],
          [5, 11, "DOWN"],
        ] as const) {
          self.position = { x, y }
          self.facing = self.lastSuccessfulMoveDirection = facing
          expect(step().action.type).toBe("MOVE")
        }
        self.position = { x: 1, y: 5 }
        self.facing = "LEFT"
        self.lastSuccessfulMoveDirection = null
        ally.status = "ACTIVE"
        ally.position = { x: 0, y: 5 }
        ally.facing = "DOWN"
        state.terrainStones = [
          { x: 1, y: 4 },
          { x: 1, y: 6 },
          { x: 2, y: 5 },
        ]
        expect(step().action.type).toBe("TURN")
        ally.position = null
        ally.status = "FALLEN"
        enemy.status = "ACTIVE"
        enemy.position = { x: 1, y: 6 }
        enemy.facing = "UP"
        state.terrainStones.pop()
        state.terrainStones.pop()
        self.facing = "UP"
        self.lastSuccessfulMoveDirection = "LEFT"
        expect(step().action).toEqual({ type: "MOVE", direction: "LEFT" })
        // Cornered with a threat to the south. Turning north exposes our rear.
        state.terrainStones.push({ x: 0, y: 5 })
        expect(step().action).not.toEqual({ type: "TURN", direction: "UP" })
        expect(step().action.type).toBe("TURN")
        self.position = { x: 5, y: 5 }
        self.facing = "RIGHT"
        self.lastSuccessfulMoveDirection = "RIGHT"
        enemy.position = { x: 6, y: 5 }
        state.terrainStones = [
          { x: 5, y: 4 },
          { x: 5, y: 6 },
          { x: 7, y: 5 },
        ]
        const probe = step(false, null, 0)
        expect(probe.action).toEqual({ type: "MOVE", direction: "RIGHT" })
        expect(step(false, probe.soldierMemory, 1).action.type).toBe("TURN")
        expect(step(false, probe.soldierMemory, 0).action).toEqual(probe.action)
        state.terrainStones = []
        enemy.position = null
        enemy.status = "FALLEN"
        self.position = { x: 5, y: 5 }
        expect(step(true).action.type).toBe(
          style === "cautious" ? "TURN" : "MOVE",
        )
        expect(step(false).action.type).toBe("MOVE")
        self.position = { x: 0, y: 4 }
        self.facing = "DOWN"
        self.lastSuccessfulMoveDirection = null
        expect(step(true, null, 11, 1).action).toEqual({
          type: "MOVE",
          direction: "RIGHT",
        })
      } finally {
        container.close()
      }
    },
    45000,
  )
}
