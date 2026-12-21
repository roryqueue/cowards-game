import { describe, expect, it } from "vitest"
import type { Soldier } from "@cowards/spec"
import { MATCH_KERNEL } from "./kernel/driver.js"
import { resolveAction } from "./movement.js"
import { createInitialGameState } from "./state.js"
import { createFakeRuntime } from "./test/fake-runtime.js"
import type { GameState } from "./types.js"

const baseInput = {
  matchId: "match-movement",
  seed: "movement-seed",
  arenaVariant: {
    id: "arena",
    name: "Arena",
    initialBounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
    terrainStones: [],
  },
  bottomPlayerId: "bottom",
  topPlayerId: "top",
  bottomStrategyRevisionId: "bottom-rev",
  topStrategyRevisionId: "top-rev",
}

const soldier = (overrides: Partial<Soldier> & { id: string }): Soldier => ({
  ownerPlayerId: "bottom",
  status: "ACTIVE",
  position: { x: 5, y: 5 },
  facing: "UP",
  lastSuccessfulMoveDirection: null,
  soldierMemory: {},
  ...overrides,
})

const stateWith = (
  soldiers: Soldier[],
  terrainStones = [] as { x: number; y: number }[],
): GameState => ({
  ...createInitialGameState(baseInput),
  soldiers,
  terrainStones,
})

describe("movement rules", () => {
  it("resolves TURN without an Advance", () => {
    const state = stateWith([soldier({ id: "mover" })])
    const result = resolveAction(
      state,
      "mover",
      { type: "TURN", direction: "LEFT" },
      { advanced: false },
    )
    expect(result.state.soldiers[0]!.facing).toBe("LEFT")
    expect(result.advanced).toBe(false)
  })

  it("resolves TURN_TO_STONE", () => {
    const state = stateWith([soldier({ id: "mover" })])
    const result = resolveAction(
      state,
      "mover",
      { type: "TURN_TO_STONE" },
      { advanced: false },
    )
    expect(result.state.soldiers[0]!.status).toBe("STONE")
    expect(result.terminalReason).toBe("SOLDIER_STONED")
  })

  it("resolves successful MOVE and updates lastSuccessfulMoveDirection", () => {
    const state = stateWith([soldier({ id: "mover" })])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "UP" },
      { advanced: false },
    )
    expect(result.state.soldiers[0]!.position).toEqual({ x: 5, y: 4 })
    expect(result.state.soldiers[0]!.lastSuccessfulMoveDirection).toBe("UP")
  })

  it("allows returns without credit", () => {
    const state = stateWith([
      soldier({ id: "mover", lastSuccessfulMoveDirection: "UP" }),
    ])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "DOWN" },
      { advanced: false },
    )
    expect(result.terminalReason).toBeUndefined()
    expect(result).toMatchObject({ moved: true, advanced: false })
    expect(result.state.soldiers[0]).toMatchObject({
      position: { x: 5, y: 6 },
      facing: "DOWN",
      lastSuccessfulMoveDirection: "DOWN",
    })
  })

  it("makes a Soldier FALLEN when moving off-board", () => {
    const state = stateWith([
      soldier({ id: "mover", position: { x: 0, y: 0 } }),
    ])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "UP" },
      { advanced: false },
    )
    expect(result.state.soldiers[0]!.status).toBe("FALLEN")
    expect(
      result.events.some(
        (summary) =>
          summary.type === "SOLDIER_FELL" &&
          JSON.stringify(summary.payload).includes("MOVED_OFF_BOARD"),
      ),
    ).toBe(true)
  })

  it("blocks movement into TerrainStone and STONE Soldiers", () => {
    const terrain = stateWith([soldier({ id: "mover" })], [{ x: 5, y: 4 }])
    expect(
      resolveAction(
        terrain,
        "mover",
        { type: "MOVE", direction: "UP" },
        { advanced: false },
      ).terminalReason,
    ).toBeUndefined()

    const stone = stateWith([
      soldier({ id: "mover" }),
      soldier({ id: "wall", status: "STONE", position: { x: 5, y: 4 } }),
    ])
    expect(
      resolveAction(
        stone,
        "mover",
        { type: "MOVE", direction: "UP" },
        { advanced: false },
      ).terminalReason,
    ).toBeUndefined()
  })

  it("resolves head-to-head collision without push", () => {
    const state = stateWith([
      soldier({ id: "mover" }),
      soldier({
        id: "target",
        ownerPlayerId: "top",
        position: { x: 5, y: 4 },
        facing: "DOWN",
      }),
    ])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "UP" },
      { advanced: false },
    )
    expect(result.terminalReason).toBeUndefined()
    expect(result.state.soldiers.map((entry) => entry.position)).toEqual([
      { x: 5, y: 5 },
      { x: 5, y: 4 },
    ])
  })

  it("blocks same-direction active collision without push", () => {
    const state = stateWith([
      soldier({ id: "mover" }),
      soldier({
        id: "target",
        ownerPlayerId: "top",
        position: { x: 5, y: 4 },
        facing: "UP",
      }),
    ])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "UP" },
      { advanced: false },
    )

    expect(result.terminalReason).toBeUndefined()
    expect(result.advanced).toBe(false)
    expect(result.state.soldiers.map((entry) => entry.position)).toEqual([
      { x: 5, y: 5 },
      { x: 5, y: 4 },
    ])
    expect(result.events[0]?.payload).toMatchObject({
      reason: "ACTIVE_SOLDIER",
      targetSoldierId: "target",
    })
  })

  it("resolves side push and pushed Soldier clears lastSuccessfulMoveDirection", () => {
    const state = stateWith([
      soldier({ id: "mover", position: { x: 4, y: 5 }, facing: "RIGHT" }),
      soldier({
        id: "pushed Soldier",
        ownerPlayerId: "top",
        position: { x: 5, y: 5 },
        facing: "UP",
        lastSuccessfulMoveDirection: "LEFT",
      }),
    ])
    const result = resolveAction(
      state,
      "mover",
      { type: "MOVE", direction: "RIGHT" },
      { advanced: false },
    )
    expect(result.state.soldiers[0]!.position).toEqual({ x: 5, y: 5 })
    expect(result.state.soldiers[1]!.position).toEqual({ x: 6, y: 5 })
    expect(result.state.soldiers[1]!.lastSuccessfulMoveDirection).toBeNull()
  })

  it("resets displaced Soldier history through the candidate activation authority", () => {
    const state = stateWith([
      soldier({
        id: "pusher",
        position: { x: 4, y: 5 },
        facing: "RIGHT",
        lastSuccessfulMoveDirection: "UP",
      }),
      soldier({
        id: "pushed",
        ownerPlayerId: "top",
        position: { x: 5, y: 5 },
        facing: "UP",
        lastSuccessfulMoveDirection: "LEFT",
      }),
    ])
    let calls = 0
    const execution = MATCH_KERNEL.runActivationFromState({
      state,
      soldierId: "pusher",
      runtime: createFakeRuntime({
        action: () => {
          calls += 1
          return calls === 1
            ? { type: "MOVE", direction: "RIGHT" }
            : { type: "TURN_TO_STONE" }
        },
      }),
    })
    expect(execution.kind).toBe("completed")
    if (execution.kind !== "completed" || execution.result === undefined) {
      throw new Error(
        `candidate activation failed: ${execution.failure?.code ?? "missing result"}`,
      )
    }

    expect(
      execution.result.state.soldiers.find(({ id }) => id === "pusher")
        ?.lastSuccessfulMoveDirection,
    ).toBe("RIGHT")
    expect(
      execution.result.state.soldiers.find(({ id }) => id === "pushed")
        ?.lastSuccessfulMoveDirection,
    ).toBeNull()
    expect(execution.result.events.map(({ type }) => type)).toContain(
      "PUSH_RESOLVED",
    )
  })

  it("resolves blocked push and push off board", () => {
    const blocked = stateWith([
      soldier({ id: "mover", position: { x: 4, y: 5 }, facing: "RIGHT" }),
      soldier({
        id: "target",
        ownerPlayerId: "top",
        position: { x: 5, y: 5 },
        facing: "UP",
      }),
      soldier({ id: "blocker", position: { x: 6, y: 5 } }),
    ])
    expect(
      resolveAction(
        blocked,
        "mover",
        { type: "MOVE", direction: "RIGHT" },
        { advanced: false },
      ).terminalReason,
    ).toBeUndefined()

    const offBoard = stateWith([
      soldier({ id: "mover", position: { x: 9, y: 5 }, facing: "RIGHT" }),
      soldier({
        id: "target",
        ownerPlayerId: "top",
        position: { x: 10, y: 5 },
        facing: "UP",
      }),
    ])
    const result = resolveAction(
      { ...offBoard, bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 } },
      "mover",
      { type: "MOVE", direction: "RIGHT" },
      { advanced: false },
    )
    expect(result.state.soldiers[1]!.status).toBe("FALLEN")
    expect(result.advanced).toBe(true)
  })
})

it.each(["bottom", "top"])(
  "a returning Push clears %s history even when pushed back",
  (ownerPlayerId) => {
    const state = stateWith([
      soldier({ id: "m", lastSuccessfulMoveDirection: "UP" }),
      soldier({
        id: "target",
        ownerPlayerId,
        position: { x: 5, y: 6 },
        facing: "LEFT",
        lastSuccessfulMoveDirection: "RIGHT",
      }),
      soldier({ id: "other", position: { x: 5, y: 8 }, ownerPlayerId: "top" }),
    ])
    const step = (
      s: GameState,
      id: string,
      direction: NonNullable<Soldier["facing"]>,
    ) => resolveAction(s, id, { type: "MOVE", direction }, { advanced: false })
    const pushed = step(state, "m", "DOWN")
    expect(pushed).toMatchObject({ moved: true, advanced: false })
    expect(pushed.events.map((e) => e.type)).toEqual([
      "PUSH_RESOLVED",
      "MOVE_ADVANCED",
    ])
    expect(pushed.state.soldiers[1]).toMatchObject({
      position: { x: 5, y: 7 },
      lastSuccessfulMoveDirection: null,
    })
    const away = step(pushed.state, "m", "UP")
    expect(away.advanced).toBe(false)
    const restored = step(away.state, "other", "UP")
    expect(restored.state.soldiers[1]).toMatchObject({
      position: { x: 5, y: 6 },
      lastSuccessfulMoveDirection: null,
    })
    expect(step(restored.state, "target", "LEFT").advanced).toBe(true)
  },
)

it("turns and blocks preserve a shuttle until the third square", () => {
  let state = stateWith(
    [soldier({ id: "m", lastSuccessfulMoveDirection: "UP" })],
    [{ x: 6, y: 5 }],
  )
  state = resolveAction(
    state,
    "m",
    { type: "TURN", direction: "RIGHT" },
    { advanced: false },
  ).state
  state = resolveAction(
    state,
    "m",
    { type: "MOVE", direction: "RIGHT" },
    { advanced: false },
  ).state
  for (const direction of ["DOWN", "UP", "DOWN"] as const) {
    const result = resolveAction(
      state,
      "m",
      { type: "MOVE", direction },
      { advanced: false },
    )
    expect(result).toMatchObject({ advanced: false, moved: true })
    state = result.state
  }
  expect(
    resolveAction(
      state,
      "m",
      { type: "MOVE", direction: "LEFT" },
      { advanced: false },
    ).advanced,
  ).toBe(true)
})
