import { expect, test } from "vitest"
import {
  matchOrders,
  revisionVisibility,
  parseDuelMatchId,
} from "@cowards/spec"
import { digest, identity, modes, schedule } from "./schedule.mjs"
import { roster } from "./roster.mjs"
import { decisions } from "./evidence.mjs"

test("balanced starts share the seed and have distinct, compatible duel IDs", () => {
  const rows = schedule()
  const hashes = Object.fromEntries(
    ["json-v1", "structured-v1"].map((orders) => [
      orders,
      Object.fromEntries(
        Object.entries(roster(orders)).map(([key, source]) => [
          key,
          digest(source),
        ]),
      ),
    ]),
  )
  expect(rows).toHaveLength(288)
  const ids = new Set()
  for (const row of rows) {
    const match = identity(row, hashes)
    const { orders, visibility } = modes[row.arm]
    expect(
      matchOrders(match.bottomStrategyRevisionId, match.topStrategyRevisionId),
    ).toBe(orders)
    expect(revisionVisibility(match.bottomStrategyRevisionId)).toBe(visibility)
    expect(parseDuelMatchId(match.matchId)).toEqual(row.slot)
    ids.add(match.matchId)
  }
  expect(ids.size).toBe(288)
  for (const group of Object.values(Object.groupBy(rows, (r) => r.group))) {
    expect(group.map((r) => r.arm)).toEqual([..."ABCDEF"])
    expect(new Set(group.map((r) => r.slot.seed)).size).toBe(1)
  }
  expect(new Set(rows.slice(0, 144).map((r) => r.a + "-" + r.b))).toEqual(
    new Set(["scout-local", "pincer-haven", "scout-pincer"]),
  )
})

test.each(["UNKNOWN", "TERRAIN_STONE", "WALL"])(
  "link Push outcome to %s in the immediately preceding grid",
  (contents) => {
    const cells = Array.from({ length: 25 }, (_, i) => ({
      dx: (i % 5) - 2,
      dy: Math.floor(i / 5) - 2,
      absoluteX: i % 5,
      absoluteY: Math.floor(i / 5),
      contents: "EMPTY",
      facing: "DOWN",
    }))
    cells[13]!.contents = "ENEMY_ACTIVE"
    cells[14]!.contents = contents
    const context = {
      soldierId: "top-soldier-1",
      activationId: "1:1:1",
      actingPlayerId: "player:duel:b",
      cycleIndex: 2,
    }
    const events = [
      { type: "AWARENESS_GRID_OBSERVED", context, privateRef: "view" },
      {
        type: "ACTION_EMITTED",
        context,
        sequence: 1,
        payload: { action: { type: "MOVE", direction: "RIGHT" } },
      },
      { type: contents === "WALL" ? "PUSH_RESOLVED" : "PUSH_BLOCKED" },
    ]
    const [d] = decisions(
      {
        events,
        private: {
          byPlayerId: {
            [context.actingPlayerId]: { view: { awarenessGrid: { cells } } },
          },
        },
      },
      { b: "local", arm: "F" },
    )
    expect(d.landing).toBe(contents)
    expect(d.hiddenOption).toBe(contents === "UNKNOWN")
    expect(d.visibleBlock).toBe(contents === "TERRAIN_STONE")
    expect(d.contact).toBe(true)
  },
)

test("a repeated direction counts only within the same stationary Activation", () => {
  const cells = Array.from({ length: 25 }, (_, i) => ({
    dx: (i % 5) - 2,
    dy: Math.floor(i / 5) - 2,
    absoluteX: i % 5,
    absoluteY: Math.floor(i / 5),
    contents: "EMPTY",
    facing: "DOWN",
  }))
  cells[13]!.contents = "ENEMY_ACTIVE"
  cells[14]!.contents = "UNKNOWN"
  const events = [0, 1, 2].flatMap((i) => {
    const context = {
      soldierId: "top-soldier-1",
      activationId: i < 2 ? "1:1:1" : "1:2:1",
      actingPlayerId: "player:duel:b",
      cycleIndex: i % 2,
    }
    return [
      { type: "AWARENESS_GRID_OBSERVED", context, privateRef: "view" },
      {
        type: "ACTION_EMITTED",
        context,
        sequence: 3 * i + 1,
        payload: { action: { type: "MOVE", direction: "RIGHT" } },
      },
      { type: "PUSH_BLOCKED" },
    ]
  })
  const actions = decisions(
    {
      events,
      private: {
        byPlayerId: { "player:duel:b": { view: { awarenessGrid: { cells } } } },
      },
    },
    { b: "local", arm: "F" },
  )
  expect(actions.filter((d) => d.repeatBlock).map((d) => d.seq)).toEqual([4])
})
