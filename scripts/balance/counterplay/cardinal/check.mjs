// Run inside the pinned experiment snapshot. No guest programs or Match files required.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  createInitialGameState,
  createAwarenessGrid,
  createSoldierBrainInput,
} from "@cowards/engine"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  matchOrders,
  revisionVisibility,
} from "@cowards/spec"
import { schedule, modes } from "./scripts/balance/counterplay/study.mjs"
import { identity } from "./scripts/balance/counterplay/schedule.mjs"
import { readFileSync } from "node:fs"

const base = createInitialGameState({
  matchId: "match:cardinal",
  seed: "seed:cardinal",
  arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:smoke:v1",
  ),
  topPlayerId: "orange",
  bottomPlayerId: "blue",
  initialInitiativePlayerId: "blue",
  topStrategyRevisionId: "revision:orange",
  bottomStrategyRevisionId: "revision:blue",
})
const self = { ...base.soldiers[0], position: { x: 5, y: 5 } }
const stones = modes.G.visibility,
  all = modes.H.visibility
const hidden = (state, mode) =>
  createAwarenessGrid(state, self, mode).cells.flatMap((c, i) =>
    c.contents === "UNKNOWN" ? [i] : [],
  )

test("all adjacent terrain masks have exactly their cardinal shadows", () => {
  const rays = [
    [0, -1, 2],
    [-1, 0, 10],
    [1, 0, 14],
    [0, 1, 22],
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ]
  for (let mask = 0; mask < 256; mask++) {
    const occupied = rays.filter((_, i) => mask & (1 << i))
    const state = {
      ...base,
      soldiers: [self],
      terrainStones: occupied.map(([dx, dy]) => ({ x: 5 + dx, y: 5 + dy })),
    }
    const expected = occupied.flatMap(([, , ...rest]) => rest)
    for (const mode of [stones, all])
      assert.deepEqual(hidden(state, mode), expected)
    assert.deepEqual(hidden(state, "clear-v1"), [])
  }
})

test("either side can screen, only STONE screens in G, and WALL stays visible", () => {
  for (const side of [1, 8]) {
    const adjacent = { ...base.soldiers[side], position: { x: 6, y: 5 } }
    const behind = { ...base.soldiers[9], position: { x: 7, y: 5 } }
    for (const status of ["ACTIVE", "STONE", "FALLEN"]) {
      const blocker = {
        ...adjacent,
        status,
        position: status === "FALLEN" ? null : adjacent.position,
      }
      const state = { ...base, soldiers: [self, blocker, behind] }
      for (const mode of [stones, all]) {
        const obscured =
          status === "STONE" || (status === "ACTIVE" && mode === all)
        assert.deepEqual(hidden(state, mode), obscured ? [14] : [])
        const grid = createSoldierBrainInput(
          state,
          self.id,
          0,
          undefined,
          false,
          "strategy-runtime-abi-v1.19",
          mode,
        ).awarenessGrid
        if (obscured)
          assert.deepEqual(grid.cells[14], {
            dx: 2,
            dy: 0,
            absoluteX: 7,
            absoluteY: 5,
            contents: "UNKNOWN",
          })
        else assert.equal(grid.cells[14].contents, "ENEMY_ACTIVE")
        assert.deepEqual(
          hidden(
            {
              ...state,
              soldiers: [self, blocker],
              bounds: { minX: 5, minY: 5, maxX: 6, maxY: 6 },
            },
            mode,
          ),
          [],
        )
      }
    }
  }
})

test("both seats carry the right modifiers at all 48 starts", () => {
  const frozen = JSON.parse(readFileSync(".planning/v1.43-manifest.json"))
  const rows = schedule()
  assert.equal(rows.length, 96)
  const ids = new Set()
  for (const [group, pair] of Object.entries(
    Object.groupBy(rows, (r) => r.group),
  )) {
    assert.deepEqual(
      pair.map((r) => r.arm),
      ["G", "H"],
      group,
    )
    const games = pair.map((r) => identity(r, frozen.hashes))
    assert.equal(games[0].seed, games[1].seed)
    for (const [i, m] of games.entries()) {
      const a = m.bottomStrategyRevisionId,
        b = m.topStrategyRevisionId
      assert.equal(matchOrders(a, b), "structured-v1")
      assert.equal(revisionVisibility(a), i ? all : stones)
      ids.add(m.matchId)
    }
    assert.throws(() =>
      matchOrders(
        games[0].bottomStrategyRevisionId,
        games[1].topStrategyRevisionId,
      ),
    )
  }
  assert.equal(ids.size, 96)
})
