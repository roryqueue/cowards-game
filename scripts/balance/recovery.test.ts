import { expect, it } from "vitest"
import {
  createInitialGameState,
  resolveMove,
  type TransitionEventSummary,
} from "@cowards/engine"
import type { Direction } from "@cowards/spec"
import { arenas } from "./design.js"
import { recovery } from "./recovery.js"

function scenario(x: number, friendly = false) {
  const { id, name, initialBounds, terrainStones } = arenas[0]!
  const start = createInitialGameState({
    matchId: "match:recovery",
    seed: "seed:recovery",
    arenaVariant: { id, name, initialBounds, terrainStones },
    bottomPlayerId: "player:bottom",
    topPlayerId: "player:top",
    bottomStrategyRevisionId: "revision:bottom",
    topStrategyRevisionId: "revision:top",
  })
  const soldier = start.soldiers[0]!,
    pusher = start.soldiers[friendly ? 1 : 8]!
  soldier.position = { x, y: 8 }
  pusher.position = { x: x - 1, y: 8 }
  pusher.facing = "RIGHT"
  const events: TransitionEventSummary[] = []
  let state = start
  function move(actor: string, direction: Direction) {
    const result = resolveMove(state, actor, direction)
    state = result.state
    events.push(...result.events)
  }
  return {
    push: () => move(pusher.id, "RIGHT"),
    advance: () => move(soldier.id, "UP"),
    measure: (...extra: TransitionEventSummary[]) =>
      recovery(start, [...events, ...extra], soldier.ownerPlayerId),
    payload: { soldierId: soldier.id },
  }
}

it("retains the original distance through repeated outward Pushes", () => {
  const s = scenario(6)
  s.push()
  s.push()
  s.advance()
  expect(s.measure()).toEqual({ outward: 1, pending: 1, recovered: 0, lost: 0 })
  s.advance()
  expect(s.measure()).toEqual({ outward: 1, pending: 0, recovered: 1, lost: 0 })
})

it("counts the first loss of ACTIVE status once, even when STONE later falls", () => {
  const s = scenario(6)
  s.push()
  expect(
    s.measure(
      { type: "SOLDIER_STONED", sequence: 3, payload: s.payload },
      { type: "SOLDIER_FELL", sequence: 4, payload: s.payload },
    ),
  ).toEqual({ outward: 1, pending: 0, recovered: 0, lost: 1 })
})

it("excludes direct falls and closes an existing episode on a later fall", () => {
  const edge = scenario(11)
  edge.push()
  expect(edge.measure()).toEqual({
    outward: 0,
    pending: 0,
    recovered: 0,
    lost: 0,
  })
  const near = scenario(10)
  near.push()
  near.push()
  expect(near.measure()).toEqual({
    outward: 1,
    pending: 0,
    recovered: 0,
    lost: 1,
  })
})

it("tracks the target through inward and lateral Pushes without counting either", () => {
  const s = scenario(4)
  s.push()
  s.push()
  expect(s.measure().outward).toBe(0)
  s.push()
  expect(s.measure().outward).toBe(1)
  const ally = scenario(6, true)
  ally.push()
  expect(ally.measure().outward).toBe(0)
})
