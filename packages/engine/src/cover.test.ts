import { expect, it } from "vitest"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  CoveredSoldierBrainInputV1Schema,
  SoldierBrainInputV119Schema,
  type LocalVisibility,
  type Soldier,
} from "@cowards/spec"
import {
  createInitialGameState,
  createSoldierBrainInput,
  createAwarenessGrid,
  resolveMove,
  resolveTurnToStone,
  resolveContraction,
} from "./index.js"
import { runUnrankedMatchV119 } from "./unranked-match.js"
import type { GameState, StrategyRuntime } from "./types.js"

const input = {
  matchId: "match:cover",
  seed: "cover",
  arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:smoke:v1",
  )!,
  bottomPlayerId: "blue",
  topPlayerId: "orange",
  initialInitiativePlayerId: "blue",
  bottomStrategyRevisionId: "rev:blue",
  topStrategyRevisionId: "rev:orange",
}
const start = createInitialGameState(input)
const at = (index: number, x: number, y: number): Soldier => ({
  ...start.soldiers[index]!,
  position: { x, y },
})
const self = at(0, 5, 5)
const staged = (...others: Soldier[]): GameState => ({
  ...start,
  terrainStones: [],
  soldiers: [self, ...others],
})
const observe = (
  state: GameState,
  visibility: LocalVisibility = "full-cover-v1",
  cycle = 0,
) =>
  createSoldierBrainInput(
    state,
    self.id,
    cycle,
    undefined,
    cycle > 0,
    "strategy-runtime-abi-v1.19",
    visibility,
  )
const grid = (state: GameState, mode: LocalVisibility) =>
  createAwarenessGrid(state, state.soldiers[0]!, mode).cells
const picture = (state: GameState, mode: LocalVisibility) =>
  grid(state, mode)
    .map((c) =>
      c.contents === "UNKNOWN"
        ? "?"
        : c.contents === "EMPTY"
          ? "."
          : c.contents === "ENEMY_ACTIVE"
            ? "E"
            : c.dx === 0 && c.dy === 0
              ? "S"
              : "#",
    )
    .join("")
    .match(/.{5}/g)

it("exhausts all 256 adjacent masks against the eight explicit shadow footprints", () => {
  const rays = [
    [0, -1, 1, 2, 3],
    [1, -1, 4],
    [1, 0, 9, 14, 19],
    [1, 1, 24],
    [0, 1, 21, 22, 23],
    [-1, 1, 20],
    [-1, 0, 5, 10, 15],
    [-1, -1, 0],
  ] as const
  for (let mask = 0; mask < 256; mask++) {
    const blockers = rays.filter((_, i) => mask & (1 << i))
    const hidden: number[] = blockers
      .flatMap(([, , ...indices]) => indices)
      .sort((a, b) => a - b)
    const terrainStones = blockers.map(([x, y]) => ({ x: x + 5, y: y + 5 }))
    const state = { ...staged(), terrainStones }
    const clear = createAwarenessGrid(state, self).cells
    expect(grid(state, "clear-v1")).toEqual(clear)
    for (const mode of ["stone-cover-v1", "full-cover-v1"] as const) {
      const cells = grid(state, mode)
      expect(cells).toEqual(
        clear.map((c, i) =>
          hidden.includes(i) ? { ...c, contents: "UNKNOWN" } : c,
        ),
      )
    }
  }
})

it("keeps WALL at contracted edges, ignores FALLEN, and neither team sees through a STONE Soldier", () => {
  for (const i of [1, 8]) {
    const adjacent = at(i, 6, 5)
    const state = staged(adjacent)
    expect(grid(state, "stone-cover-v1")[14]?.contents).toBe("EMPTY")
    expect(grid(state, "full-cover-v1")[14]?.contents).toBe("UNKNOWN")
    expect(
      grid(staged({ ...adjacent, status: "STONE" }), "stone-cover-v1")[14]
        ?.contents,
    ).toBe("UNKNOWN")
    expect(
      grid(
        staged({ ...adjacent, status: "FALLEN", position: null }),
        "full-cover-v1",
      )[14]?.contents,
    ).toBe("EMPTY")
  }
  const state = resolveContraction({
    ...staged(at(8, 6, 5)),
    bounds: { minX: 4, maxX: 7, minY: 4, maxY: 7 },
  }).state
  expect(state.bounds).toEqual({ minX: 5, minY: 5, maxX: 6, maxY: 6 })
  expect(
    grid(state, "full-cover-v1").filter((c) => c.contents === "WALL"),
  ).toHaveLength(21)
})

it("staged sidestep reveals the enemy at (5,3) on the next Cycle", () => {
  const state = { ...staged(at(8, 5, 3)), terrainStones: [{ x: 5, y: 4 }] }
  const moved = resolveMove(state, self.id, "RIGHT")
  expect(moved.advanced).toBe(true)
  expect(picture(state, "stone-cover-v1")).toEqual([
    ".???.",
    "..#..",
    "..S..",
    ".....",
    ".....",
  ])
  expect(picture(moved.state, "stone-cover-v1")).toEqual([
    "?E...",
    ".#...",
    "..S..",
    ".....",
    ".....",
  ])
  expect(
    observe(moved.state, "stone-cover-v1", 1).awarenessGrid.cells[1]?.contents,
  ).toBe("ENEMY_ACTIVE")
})

it("staged sideways Push has identical inputs for ground, terrain or an occupant with facing, but resolves on the true board", () => {
  const empty = staged(at(8, 6, 5))
  const occupied = staged(at(8, 6, 5), at(9, 7, 5))
  const terrain = { ...empty, terrainStones: [{ x: 7, y: 5 }] }
  const seen = observe(empty)
  for (const other of [occupied, terrain])
    expect(JSON.stringify(observe(other))).toBe(JSON.stringify(seen))
  expect(seen.awarenessGrid.cells[14]).toEqual({
    dx: 2,
    dy: 0,
    absoluteX: 7,
    absoluteY: 5,
    contents: "UNKNOWN",
  })
  expect(CoveredSoldierBrainInputV1Schema.safeParse(seen).success).toBe(true)
  expect(SoldierBrainInputV119Schema.safeParse(seen).success).toBe(false)
  for (const extra of [{ facing: "UP" }, { owner: "blue" }, { dx: 1 }]) {
    const bad = globalThis.structuredClone(seen)
    Object.assign(bad.awarenessGrid.cells[14]!, extra)
    expect(CoveredSoldierBrainInputV1Schema.safeParse(bad).success).toBe(false)
  }
  expect(resolveMove(empty, self.id, "RIGHT").events[0]?.type).toBe(
    "PUSH_RESOLVED",
  )
  for (const state of [occupied, terrain])
    expect(resolveMove(state, self.id, "RIGHT").events[0]?.type).toBe(
      "PUSH_BLOCKED",
    )
})

it("staged voluntary STONE screens a teammate under Stone cover and already blocked under Full cover", () => {
  const ally = at(1, 5, 4)
  const state = staged(ally, at(8, 6, 3))
  const after = resolveTurnToStone(state, ally.id).state
  for (const mode of ["stone-cover-v1", "full-cover-v1"] as const) {
    expect(grid(state, mode)[3]?.contents).toBe(
      mode === "stone-cover-v1" ? "ENEMY_ACTIVE" : "UNKNOWN",
    )
    expect(grid(after, mode)[3]?.contents).toBe("UNKNOWN")
  }
})

it("checks visibility before runtime and refreshes observations without changing equal Actions or the commander view", () => {
  const play = (tag: string) => {
    const calls: string[] = []
    const boards: unknown[] = []
    const runtime: StrategyRuntime = {
      selectActivations(i) {
        boards.push(i.board)
        const soldier = i.mySoldiers.find((s) => s.status === "ACTIVE")!
        return {
          ok: true,
          value: {
            activationOrders: [{ soldierId: soldier.id }],
            strategyMemory: null,
          },
        }
      },
      runSoldierBrain(i) {
        calls.push(i.awarenessGrid.cells[14]!.contents)
        return {
          ok: true,
          value: {
            action:
              i.cycleIndex === 0
                ? { type: "MOVE", direction: i.self.facing! }
                : { type: "TURN_TO_STONE" },
            soldierMemory: null,
          },
        }
      },
    }
    const run = runUnrankedMatchV119({
      ...input,
      bottomStrategyRevisionId: "rev:" + tag + "blue",
      topStrategyRevisionId: "rev:" + tag + "orange",
      runtime,
    })
    if (run.kind !== "completed") throw Error(run.failure.code)
    const events = run.result.events
    return {
      calls,
      boards,
      actions: events.filter((e) => e.type === "ACTION_EMITTED"),
      outcome: run.result.state.outcome,
    }
  }
  expect(() =>
    runUnrankedMatchV119({
      ...input,
      bottomStrategyRevisionId: "rev:stone-cover-v1:a",
      runtime: {} as StrategyRuntime,
    }),
  ).toThrow(/visibility/)
  const clear = play("")
  const full = play("full-cover-v1:")
  expect(full.calls[0]).toBe("UNKNOWN")
  expect(full.calls[2]).toBe("EMPTY")
  expect(clear.calls[0]).toBe("FRIENDLY_ACTIVE")
  expect({ ...full, calls: [] }).toEqual({ ...clear, calls: [] })
  expect(full).toEqual(play("full-cover-v1:"))
})

it("Stone cover conceals occupants across the whole shadow but leaves a Push landing readable", () => {
  const mode = "stone-cover-v1"
  const covered = { ...staged(), terrainStones: [{ x: 5, y: 4 }] }
  const baseline = observe(covered, mode)
  for (const x of [4, 5, 6]) {
    for (const team of [1, 8]) {
      const hidden = at(team, x, 3)
      const blocked = { ...covered, soldiers: [self, hidden] }
      expect(observe(blocked, mode)).toEqual(baseline)
      expect(observe(blocked, mode).awarenessGrid.cells[x - 3]).toEqual({
        absoluteX: x,
        absoluteY: 3,
        dx: x - 5,
        dy: -2,
        contents: "UNKNOWN",
      })
    }
  }
  const push = staged(at(8, 6, 5))
  for (const [state, contents] of [
    [push, "EMPTY"],
    [{ ...push, terrainStones: [{ x: 7, y: 5 }] }, "TERRAIN_STONE"],
    [staged(at(8, 6, 5), at(1, 7, 5)), "FRIENDLY_ACTIVE"],
  ] satisfies [GameState, string][]) {
    expect(observe(state, mode).awarenessGrid.cells[14]?.contents).toBe(
      contents,
    )
  }
})
