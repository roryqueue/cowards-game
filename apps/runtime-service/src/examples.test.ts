import { expect, it } from "vitest"
import { exampleIds, exampleMenu, exampleSource } from "@cowards/spec/examples"
import { evaluatePlayground } from "./local.js"

const languages = ["typescript", "python", "rust", "zig"] as const
it("offers the same optional interfaces in every language", () => {
  expect(exampleMenu.map((e) => e.runnable)).toEqual([
    false,
    true,
    true,
    true,
    true,
  ])
  for (const language of languages) {
    const sources = exampleIds.map((id) => exampleSource(id, language))
    expect(new Set(sources).size).toBe(5)
    expect(sources[0]).toContain("Fill in both")
  }
})
it.runIf(process.env.COWARDS_RUN_CONTAINER_SANDBOX === "1").each(languages)(
  "checks both isolated callbacks of every runnable %s example",
  (sourceFormat) => {
    for (const id of exampleIds) {
      if (id === "skeleton") continue
      const draft = { sourceFormat, source: exampleSource(id, sourceFormat) }
      function run(setup: unknown) {
        const result = evaluatePlayground({ draft, setup })
        expect({ id, status: result.status, message: result.message }).toEqual({
          id,
          status: "valid",
          message: undefined,
        })
        return result.raw
      }
      const objective = { targetX: 0, targetY: 0, signal: 0 }
      expect(
        run({
          method: "selectActivations",
          side: "top",
          initialInitiative: "second",
        }),
      ).toEqual({
        activationOrders:
          id === "objective" ? [{ soldierId: "top-soldier-1", objective }] : [],
        strategyMemory: id === "memory" ? true : null,
      })
      const brain = { method: "soldierBrain", terrainStones: [{ x: 2, y: 10 }] }
      expect(run(brain)).toEqual({
        action: { type: "WAIT" },
        soldierMemory:
          id === "memory" ? true : id === "grid" ? "TERRAIN_STONE" : null,
      })
      if (id === "memory") {
        expect(run({ ...brain, soldierMemory: true })).toMatchObject({
          soldierMemory: false,
        })
        expect(
          run({ method: "selectActivations", strategyMemory: true }),
        ).toMatchObject({ strategyMemory: false })
      }
      if (id === "objective")
        expect(run({ ...brain, objective })).toMatchObject({ soldierMemory: 0 })
    }
  },
  180000,
)
