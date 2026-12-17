import { expect, it } from "vitest"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  INITIAL_BOUNDS,
  halfTurn,
  revisionCoordinates,
  isLocalRevision,
  type SoldierBrainInput,
  type StrategyInput,
} from "@cowards/spec"
import { runUnrankedMatchV119 } from "./unranked-match.js"

const cross = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
  (a) => a.id === "arena:standard-cross:v1",
)!
const turn = halfTurn(INITIAL_BOUNDS)
const objective = { targetX: 2, targetY: 7, signal: 0 }
it("rotates around the original arena even after contraction", () => {
  for (let x = -2; x < 14; x++)
    for (let y = -2; y < 14; y++) {
      expect(turn.point({ x, y })).toEqual({ x: 11 - x, y: 11 - y })
      expect(turn.point(turn.point({ x, y }))).toEqual({ x, y })
    }
  for (let n = 0; n < 6; n++) {
    const b = { minX: n, minY: 0, maxX: 11 - n, maxY: 11 - n }
    expect(turn.bounds(b)).toEqual({ ...b, minY: n, maxY: 11 })
    expect(turn.bounds(turn.bounds(b))).toEqual(b)
  }
  for (const direction of ["UP", "RIGHT", "DOWN", "LEFT"] as const)
    for (const type of ["MOVE", "TURN"] as const)
      expect(turn.action(turn.action({ type, direction }))).toEqual({
        type,
        direction,
      })
  expect(turn.action({ type: "MOVE", direction: "RIGHT" })).toEqual({
    type: "MOVE",
    direction: "LEFT",
  })
  expect(turn.action({ type: "TURN_TO_STONE" })).toEqual({
    type: "TURN_TO_STONE",
  })
  expect(turn.target(objective)).toEqual({ targetX: 9, targetY: 4, signal: 0 })
  expect(turn.target(turn.target(objective))).toEqual(objective)
  const id =
    "strategy-revision:workshop:zig:relative-v1:structured-v1:stone-cover-v1:" +
    "a".repeat(64)
  expect(isLocalRevision(id)).toBe(true)
  expect(isLocalRevision(id.replace("relative-v1", "relative-v2"))).toBe(false)
  expect(revisionCoordinates(id.replace("relative-v1:", ""))).toBe("global-v1")
})
function play(relative: boolean, bottom: boolean, settings: string) {
  const calls: SoldierBrainInput[] = [],
    rounds: StrategyInput[] = []
  const run = runUnrankedMatchV119({
    matchId: "practice",
    seed: "practice",
    arenaVariant: cross,
    initialInitiativePlayerId: "p2",
    bottomPlayerId: "p1",
    topPlayerId: "p2",
    bottomStrategyRevisionId:
      "revision:" + (bottom ? "relative-v1:" : "") + settings + "b",
    topStrategyRevisionId:
      "revision:" + (relative ? "relative-v1:" : "") + settings + "t",
    runtime: {
      selectActivations(i) {
        const top = i.mySoldiers[0]!.ownerPlayerId === "p2"
        if (top) rounds.push(i)
        const s = i.mySoldiers.find((s) => s.status === "ACTIVE")
        const target =
          top && !relative && settings.includes("structured")
            ? turn.target(objective)
            : objective
        return {
          ok: true,
          value: {
            activationOrders: s ? [{ soldierId: s.id, objective: target }] : [],
            strategyMemory: objective,
          },
        }
      },
      runSoldierBrain(i) {
        if (i.self.ownerPlayerId === "p2") calls.push(i)
        return {
          ok: true,
          value: {
            action:
              i.cycleIndex === 0
                ? {
                    type: "MOVE",
                    direction: i.startingSide === "bottom" ? "UP" : "DOWN",
                  }
                : { type: "TURN_TO_STONE" },
            soldierMemory: objective,
          },
        }
      },
    },
  })
  if (run.kind !== "completed") throw Error(run.failure.code)
  return { calls, rounds, events: run.result.events, state: run.result.state }
}
for (const orders of ["", "structured-v1:"])
  for (const cover of ["", "stone-cover-v1:", "full-cover-v1:"]) {
    it(
      "preserves canonical events, private values and outcome for " +
        (orders || "JSON ") +
        (cover || "Clear"),
      () => {
        const global = play(false, false, orders + cover)
        for (const bottom of [false, true]) {
          const run = play(true, bottom, orders + cover)
          expect(run.events).toEqual(global.events)
          expect(run.state.outcome).toEqual(global.state.outcome)
          expect(run.state.soldiers).toEqual(global.state.soldiers)
          expect(run.rounds[0]).toMatchObject({
            startingSide: "bottom",
            hasInitialInitiative: true,
            hasRoundInitiative: true,
          })
          expect(run.rounds[0]!.board.terrainStones).toContainEqual({
            x: 8,
            y: 9,
          })
          expect(run.rounds[1]!.strategyMemory).toEqual(objective)
          expect(run.calls[0]).toMatchObject({
            startingSide: "bottom",
            objective,
            self: {
              id: "top-soldier-1",
              position: { x: 9, y: 11 },
              facing: "UP",
            },
          })
          expect(run.calls[1]).toMatchObject({
            soldierMemory: objective,
            self: {
              position: { x: 9, y: 10 },
              lastSuccessfulMoveDirection: "UP",
            },
          })
          expect(global.calls[1]!.self).toMatchObject({
            position: { x: 2, y: 1 },
            facing: "DOWN",
          })
          expect(run.calls.some((c) => !("objective" in c))).toBe(true)
          expect(run.calls[0]!.awarenessGrid.cells[22]).toMatchObject({
            absoluteY: 13,
            contents: "WALL",
          })
          for (const [i, call] of run.calls.entries()) {
            const grid = call.awarenessGrid.cells
            expect(turn.cells(grid)).toEqual(
              global.calls[i]!.awarenessGrid.cells,
            )
            expect(grid[12]!.contents).toBe("FRIENDLY_ACTIVE")
            expect(
              grid.every(
                (c, i) =>
                  c.dx === (i % 5) - 2 &&
                  c.dy === Math.floor(i / 5) - 2 &&
                  c.absoluteX === call.self.position!.x + c.dx &&
                  c.absoluteY === call.self.position!.y + c.dy,
              ),
            ).toBe(true)
          }
        }
      },
    )
  }
