import { expect, it } from "vitest"
import {
  createInitialGameState,
  createSoldierBrainInputV119,
  createStrategyInputV119,
  type StrategyRuntime,
} from "@cowards/engine"
import {
  createSelectedCurrentRuntimeFromRevisionV119,
  openPracticeContainer,
} from "@cowards/runtime-js/worker"
import type { Direction } from "@cowards/spec"
import {
  arenas,
  crossChallengers,
  extended,
  contactProbes,
  isolated,
  newRivals,
  sentinels,
} from "./design.js"
import { revision } from "./execute.js"

// Synthetic tactical positions only. Use the same input builders, runtime
// and isolated adapter as the study rather than evaluating Strategy strings.
function initialState(arena = arenas[0]!) {
  const { id, name, initialBounds, terrainStones } = arena
  return createInitialGameState({
    matchId: "match:tactics",
    seed: "seed:tactics",
    arenaVariant: { id, name, initialBounds, terrainStones },
    bottomPlayerId: "player:bottom",
    topPlayerId: "player:top",
    bottomStrategyRevisionId: "revision:bottom",
    topStrategyRevisionId: "revision:top",
  })
}

function decide(
  runtime: StrategyRuntime,
  enemyX: number,
  facing: Direction,
  {
    advanced = false,
    closing = false,
    blocked = false,
    selfX = 5,
    allyY = 0,
  } = {},
) {
  const state = initialState()
  // Isolate the actor except when checking edge priority against a
  // second ACTIVE Soldier that would otherwise be selected first.
  const self = state.soldiers[closing ? 1 : 0]!
  const enemy = state.soldiers[8]!
  for (const soldier of state.soldiers) {
    if (soldier !== self && soldier !== enemy) soldier.status = "STONE"
  }
  if (closing) {
    const other = state.soldiers[0]!
    other.status = "ACTIVE"
    other.position = { x: 5, y: 5 }
  }
  if (allyY) {
    const other = state.soldiers[1]!
    other.status = "ACTIVE"
    other.position = { x: 7, y: allyY }
    other.facing = "UP"
    state.roundNumber = state.activationCount = 2
  }
  self.position = { x: selfX, y: 5 }
  enemy.position = { x: enemyX, y: 5 }
  enemy.facing = facing
  if (advanced) self.lastSuccessfulMoveDirection = "UP"
  if (blocked) state.terrainStones.push({ x: enemyX + 1, y: 5 })
  if (closing) state.roundNumber = state.activationCount = 4
  const orders = runtime.selectActivations(
    createStrategyInputV119(state, self.ownerPlayerId),
  )
  if (!orders.ok) throw new Error(orders.violation.message)
  const first = allyY
    ? orders.value.activationOrders.find((o) => o.soldierId === self.id)
    : orders.value.activationOrders[0]
  if (!first) return null
  expect(first.soldierId).toBe(self.id)
  const result = runtime.runSoldierBrain(
    createSoldierBrainInputV119(
      state,
      self.id,
      advanced ? 2 : 1,
      advanced,
      first.objective,
    ),
  )
  if (!result.ok) throw new Error(result.violation.message)
  return result.value.action
}

function checkPinExceptions(runtime: StrategyRuntime) {
  const state = initialState()
  const self = state.soldiers[0]!,
    enemy = state.soldiers[8]!,
    second = state.soldiers[9]!
  for (const s of state.soldiers)
    if (s !== self && s !== enemy) s.status = "STONE"
  const selected = () => {
    const orders = runtime.selectActivations(
      createStrategyInputV119(state, self.ownerPlayerId),
    )
    if (!orders.ok) throw new Error(orders.violation.message)
    return orders.value.activationOrders.map((order) => order.soldierId)
  }
  self.position = { x: 0, y: 5 }
  enemy.position = { x: 1, y: 5 }
  enemy.facing = "LEFT"
  expect(selected()).toEqual([self.id])
  self.position = { x: 5, y: 5 }
  enemy.position = { x: 6, y: 5 }
  expect(selected()).toEqual([])
  // The rear-square heuristic, unlike the Push check, ignores reversal.
  second.status = "ACTIVE"
  second.position = { x: 5, y: 3 }
  second.facing = "UP"
  self.lastSuccessfulMoveDirection = "DOWN"
  expect(selected()).toEqual([self.id])
  state.terrainStones.push({ x: 5, y: 4 })
  expect(selected()).toEqual([])
  enemy.facing = "UP"
  self.lastSuccessfulMoveDirection = "LEFT"
  expect(selected()).toEqual([])
  self.lastSuccessfulMoveDirection = "UP"
  expect(selected()).toEqual([self.id])
}

function checkRecovery(
  runtime: StrategyRuntime,
  priority: boolean,
  movement: boolean,
) {
  const state = initialState()
  const [edge, inner] = [state.soldiers[0]!, state.soldiers[1]!]
  edge.position = { x: 0, y: 5 }
  inner.position = { x: 7, y: 5 }
  for (const s of state.soldiers.slice(2, 8)) s.status = "STONE"
  const first = runtime.selectActivations(
    createStrategyInputV119(state, edge.ownerPlayerId),
  )
  if (!first.ok) throw new Error(first.violation.message)
  expect(first.value.activationOrders[0]?.soldierId).toBe(edge.id)
  // The unselected Soldier has been pushed outward between selections.
  state.players[0].strategyMemory = first.value.strategyMemory
  inner.position = { x: 8, y: 5 }
  expect(
    runtime.selectActivations(
      createStrategyInputV119(state, edge.ownerPlayerId),
    ),
  ).toMatchObject({
    ok: true,
    value: { activationOrders: [{ soldierId: priority ? inner.id : edge.id }] },
  })

  // An already advanced Soldier with rear cover would normally hold.
  // A Push has put it one step farther from the center than expected.
  edge.position = { x: 4, y: 5 }
  edge.lastSuccessfulMoveDirection = "UP"
  state.terrainStones.push({ x: 4, y: 6 })
  const action = (expected: number) => {
    edge.soldierMemory = { expected, goal: expected }
    return runtime.runSoldierBrain(
      createSoldierBrainInputV119(
        state,
        edge.id,
        2,
        true,
        first.value.activationOrders[0]!.objective,
      ),
    )
  }
  const hold = { type: "TURN", direction: "UP" }
  expect(action(2)).toMatchObject({ ok: true, value: { action: hold } })
  expect(action(1)).toMatchObject({
    ok: true,
    value: { action: movement ? { type: "MOVE", direction: "RIGHT" } : hold },
  })
}

it
  .runIf(process.env.BALANCE_DOCKER === "1")
  .each([
    ...contactProbes,
    ...extended,
    "citadel-pin" as const,
    "flanker-pin" as const,
    "press-pin" as const,
    ...crossChallengers,
    ...newRivals,
    "relay-open" as const,
    "side-switch" as const,
    ...sentinels,
    ...isolated,
    "switch" as const,
    "switch-v3" as const,
  ])(
  "checks %s against tactical positions in Docker",
  (key) => {
    const container = openPracticeContainer()
    try {
      const rev = revision(key)
      const runtime = createSelectedCurrentRuntimeFromRevisionV119(rev, {
        adapter: container.adapter,
        timeoutMs: rev.runtime.limits.timeoutMs,
      })
      if (key === "side-switch") {
        for (const bottom of [true, false]) {
          const state = initialState(arenas[1]!)
          const owner = bottom ? "player:bottom" : "player:top"
          const choose = () =>
            runtime.selectActivations(createStrategyInputV119(state, owner))
          const first = choose()
          if (!first.ok) throw new Error(first.violation.message)
          expect(first.value.strategyMemory).toEqual({ bottom })
          const order = first.value.activationOrders[0]!
          const shape = bottom
            ? { post: expect.any(Object) }
            : { route: expect.any(Array) }
          expect(order.objective).toMatchObject(shape)
          const decision = runtime.runSoldierBrain(
            createSoldierBrainInputV119(
              state,
              order.soldierId,
              0,
              false,
              order.objective,
            ),
          )
          expect(decision.ok).toBe(true)
          state.players[bottom ? 0 : 1]!.strategyMemory =
            first.value.strategyMemory
          state.soldiers.find((s) => s.ownerPlayerId === owner)!.position = {
            x: 5,
            y: 5,
          }
          expect(choose()).toMatchObject({
            ok: true,
            value: {
              strategyMemory: { bottom },
              activationOrders: [{ objective: shape }],
            },
          })
        }
        return
      }
      const right = { type: "MOVE", direction: "RIGHT" }
      const up = { type: "MOVE", direction: "UP" }
      expect(decide(runtime, 6, "UP")).toEqual(right)
      expect(decide(runtime, 7, "RIGHT")).toEqual(
        key === "separate-contact" ? up : right,
      )
      const headOn = decide(runtime, 6, "LEFT", { advanced: true })
      if (newRivals.some((k) => k === key)) {
        expect(decide(runtime, 11, "UP", { selfX: 10 })).toEqual(right)
        const hold =
          key === "haven" ? null : { type: "TURN", direction: "RIGHT" }
        expect(headOn).toEqual(hold)
        expect(decide(runtime, 6, "UP", { blocked: true })).toEqual(hold)
        if (key === "orbit") {
          expect(decide(runtime, 7, "UP")).toEqual({
            type: "MOVE",
            direction: "DOWN",
          })
        } else if (key === "vice") {
          // A Push can put the target's rear on an ally or expose that ally's rear.
          expect(decide(runtime, 6, "UP", { allyY: 6 })).toEqual(right)
          expect(decide(runtime, 6, "UP", { allyY: 4 })).toEqual(hold)
        } else {
          expect(
            decide(runtime, 7, "UP", {
              selfX: 0,
              closing: true,
              advanced: true,
            }),
          ).toEqual(right)
        }
        return
      }
      const challenger = crossChallengers.some((k) => k === key)
      if (key === "relay" || key.endsWith("-pin")) checkPinExceptions(runtime)
      if (
        key === "warden" ||
        key === "relay" ||
        challenger ||
        key.endsWith("-pin")
      ) {
        // Leave the pinned Soldier idle instead of risking a failed Advance.
        expect(headOn).toBeNull()
      } else if (key === "separate-contact" || key === "approach-contact") {
        expect(headOn).toEqual({ type: "TURN", direction: "UP" })
        expect(decide(runtime, 6, "UP", { blocked: true })).toEqual(up)
        expect(
          decide(runtime, 6, "UP", { blocked: true, advanced: true }),
        ).toEqual(headOn)
      } else {
        expect(headOn).toEqual({ type: "TURN", direction: "RIGHT" })
      }
      if (
        key === "sentinel" ||
        key === "sentinel-v2" ||
        key === "priority-only" ||
        key === "movement-only"
      ) {
        checkRecovery(
          runtime,
          key === "sentinel-v2" || key === "priority-only",
          key === "sentinel-v2" || key === "movement-only",
        )
        expect(
          decide(runtime, 7, "UP", { advanced: true, closing: true, selfX: 0 }),
        ).toEqual(right)
      } else if (
        key === "press" ||
        key === "pincer" ||
        key === "relay" ||
        key === "relay-open" ||
        challenger ||
        key.endsWith("-pin")
      ) {
        expect(decide(runtime, 11, "UP", { selfX: 10 })).toEqual(right)
        if (
          key === "relay" ||
          key === "relay-open" ||
          challenger ||
          key.endsWith("-pin")
        ) {
          // A blocked side Push removes the only immediate opportunity.
          const blocked = decide(runtime, 6, "UP", { blocked: true })
          if (key !== "relay-open") expect(blocked).toBeNull()
          else expect(blocked).not.toBeNull()
        }
      } else if (key === "switch" || key === "switch-v3") {
        const cross = initialState(arenas[1]!)
        const choose = () =>
          runtime.selectActivations(
            createStrategyInputV119(cross, "player:bottom"),
          )
        const first = choose()
        if (!first.ok) throw new Error(first.violation.message)
        expect(first.value.strategyMemory).toEqual({ cross: true })
        cross.players[0].strategyMemory = first.value.strategyMemory
        cross.terrainStones.length = 0
        expect(choose()).toMatchObject({
          ok: true,
          value: {
            activationOrders: [
              {
                objective:
                  key === "switch"
                    ? { goal: expect.any(Array) }
                    : { post: expect.any(Object) },
              },
            ],
          },
        })
      } else if (key === "flanker" || key === "scout") {
        expect(decide(runtime, 6, "UP", { blocked: true })).toEqual({
          type: "MOVE",
          direction: "DOWN",
        })
      } else if (key === "citadel") {
        const state = initialState()
        state.roundNumber = state.activationCount = 2
        const orders = runtime.selectActivations(
          createStrategyInputV119(state, "player:bottom"),
        )
        expect(orders).toMatchObject({
          ok: true,
          value: {
            activationOrders: [
              { objective: { post: { x: 5, y: 6 } } },
              { objective: { post: { x: 6, y: 6 } } },
            ],
          },
        })
      }
    } finally {
      container.close()
    }
  },
  30000,
)
