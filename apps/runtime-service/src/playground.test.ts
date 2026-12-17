import { expect, it, vi } from "vitest"
import * as provider from "./local-provider.js"
import { CANONICAL_ARENA_CATALOG_V1_37 } from "@cowards/spec"
import { runUnrankedMatchV119 } from "@cowards/engine/unranked-match"
import { evaluatePlayground } from "./local.js"

const source = `export default {
 selectActivations(i){return {activationOrders:[],strategyMemory:i.strategyMemory}},
 soldierBrain(i){return {action:{type:"WAIT"},soldierMemory:i.soldierMemory}}
}`
const preview = (setup: unknown, settings = {}) =>
  evaluatePlayground({ preview: true, draft: { source, ...settings }, setup })
const brain = { method: "soldierBrain" }
const commander = { method: "selectActivations" }
it("previews need no compiler and a provider outage gives no Strategy verdict", () => {
  const compile = vi
    .spyOn(provider, "checkPracticeProvider")
    .mockImplementation(() => {
      throw new Error("internal provider details")
    })
  try {
    expect(preview(brain).status).toBe("preview")
    expect(compile).not.toHaveBeenCalled()
    const result = evaluatePlayground({ draft: { source }, setup: brain })
    expect(result.status).toBe("system_failure")
    expect(JSON.stringify(result)).not.toContain("internal provider details")
    expect(compile).toHaveBeenCalledTimes(1)
  } finally {
    compile.mockRestore()
  }
})
it.each(["bottom", "top"])(
  "matches both actual first invocations for %s acting second",
  (side) => {
    const player = "player:workshop-local",
      other = "player:opponent:reckless"
    let selection, decision
    runUnrankedMatchV119({
      matchId: "practice",
      seed: "clock",
      arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
        (a) => a.id === "arena:smoke:v1",
      )!,
      bottomPlayerId: side === "bottom" ? player : other,
      topPlayerId: side === "top" ? player : other,
      initialInitiativePlayerId: other,
      bottomStrategyRevisionId:
        "rev:author-v1:relative-v1:structured-v1:stone-cover-v1:a",
      topStrategyRevisionId:
        "rev:author-v1:relative-v1:structured-v1:stone-cover-v1:b",
      runtime: {
        selectActivations(input) {
          if (input.mySoldiers[0]?.ownerPlayerId === player) selection ??= input
          return {
            ok: true,
            value: { activationOrders: [], strategyMemory: null },
          }
        },
        runSoldierBrain(input) {
          if (input.self.ownerPlayerId === player) decision ??= input
          return {
            ok: true,
            value: { action: { type: "TURN_TO_STONE" }, soldierMemory: null },
          }
        },
      },
    })
    for (const [method, input] of [
      ["soldierBrain", decision],
      ["selectActivations", selection],
    ]) {
      expect(input).toBeDefined()
      expect(preview({ method, side, initialInitiative: "second" })).toEqual({
        status: "preview",
        synthetic: false,
        input,
      })
    }
  },
)
it("derives cover after contraction and separates synthetic edits from observations", () => {
  const bounds = { minX: 2, minY: 2, maxX: 9, maxY: 9 }
  const setup = {
    ...brain,
    bounds,
    phaseNumber: 3,
    roundNumber: 4,
    soldierMemory: false,
    activationMemory: 0,
    soldiers: [
      {
        side: "bottom",
        number: 1,
        position: { x: 5, y: 6 },
        status: "ACTIVE",
        facing: "LEFT",
      },
    ],
    terrainStones: [{ x: 5, y: 5 }],
  }
  const p = preview(setup)
  expect(p.input).toMatchObject({
    boardBounds: bounds,
    contractsAfterRound: true,
    activationMemory: 0,
    soldierMemory: false,
  })
  expect(p.input).not.toHaveProperty("objective")
  expect(p.input?.awarenessGrid).toMatchObject({
    cells: expect.arrayContaining([
      expect.objectContaining({ contents: "UNKNOWN", dx: 0, dy: -2 }),
    ]),
  })
  expect(
    preview({ ...setup, syntheticCells: [{ index: 2, contents: "EMPTY" }] }),
  ).toMatchObject({ status: "preview", synthetic: true })
  expect(
    preview(
      { ...brain, side: "top", objective: false },
      {
        orderContract: "json-v1",
        callbacks: "classic",
        coordinateMode: "global-v1",
      },
    ).input,
  ).toMatchObject({ startingSide: "top", objective: false })
})
it("rejects malformed and excessive setup before any sandbox work", () => {
  for (const setup of [
    { ...brain, soldier: 9 },
    { ...brain, cycleIndex: 12 },
    { ...brain, terrainStones: [{ x: 2, y: 11 }] },
    { ...brain, objective: { targetX: 12, targetY: 0, signal: 0 } },
    { ...brain, syntheticCells: [{ index: 12, contents: "UNKNOWN" }] },
    {
      ...brain,
      soldierMemory: "x".repeat(2040),
      activationMemory: "x".repeat(10),
    },
    { ...commander, strategyMemory: "x".repeat(32768) },
    { ...commander, side: "rival" },
    { ...commander, source },
  ])
    expect(evaluatePlayground({ draft: { source }, setup }).status).toBe(
      "invalid_setup",
    )
  expect(
    preview(
      { ...brain, syntheticCells: [{ index: 0, contents: "UNKNOWN" }] },
      { visibility: "clear-v1" },
    ).status,
  ).toBe("invalid_setup")
  expect(
    preview(
      { ...brain, objective: "a".repeat(1025) },
      { orderContract: "json-v1" },
    ).status,
  ).toBe("invalid_setup")
  expect(
    evaluatePlayground({ draft: { source: "é".repeat(32769) }, setup: brain })
      .status,
  ).toBe("invalid_setup")
})
it.runIf(process.env.COWARDS_RUN_CONTAINER_SANDBOX === "1")(
  "runs only the requested callback and retains raw invalid decisions",
  () => {
    const run = (setup: unknown, text = source) =>
      evaluatePlayground({ setup, draft: { source: text } })
    expect(run({ ...commander, strategyMemory: 0 })).toMatchObject({
      status: "valid",
      raw: { activationOrders: [], strategyMemory: 0 },
    })
    expect(
      run(
        { ...brain, soldierMemory: false },
        source.replace("activationOrders:[]", "activationOrders:42"),
      ),
    ).toMatchObject({
      status: "valid",
      raw: { action: { type: "WAIT" }, soldierMemory: false },
    })
    expect(run(brain, source.replace("WAIT", "BAD"))).toMatchObject({
      status: "strategy_violation",
      raw: { action: { type: "BAD" } },
    })
    expect(
      run(
        commander,
        source.replace(
          "activationOrders:[]",
          'activationOrders:[{soldierId:"top-soldier-1"}]',
        ),
      ).status,
    ).toBe("strategy_violation")
    expect(
      run(brain, source.replace("return {action", "for(;;){} return {action"))
        .status,
    ).toBe("timeout")
  },
  60000,
)
