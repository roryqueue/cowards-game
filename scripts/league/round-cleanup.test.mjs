import assert from "node:assert/strict"
import test from "node:test"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  duelSlot,
} from "@cowards/spec"
import { runUnrankedMatchV119 } from "@cowards/engine/unranked-match"
import { recordCurrentChronicleTestSupport } from "@cowards/replay/test/current-recording"
import { createReplay, projectPublicChronicle } from "@cowards/replay"
import { game } from "../balance/arenas/frames.mjs"

const slot = duelSlot(0)
function play() {
  const execution = runUnrankedMatchV119({
    ...slot,
    matchId: "match:cleanup",
    arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (a) => a.id === "arena:smoke:v1",
    ),
    bottomStrategyRevisionId: "rev:author-v1:bottom",
    topStrategyRevisionId: "rev:author-v1:top",
    runtime: {
      selectActivations() {
        return {
          ok: true,
          value: { activationOrders: [], strategyMemory: null },
        }
      },
      runSoldierBrain({
        phaseNumber,
        roundNumber,
        cycleIndex,
        self,
        startingSide,
      }) {
        // Let one automatic fill miss credit, then leave six more owing in R4.
        const advance =
          phaseNumber === 1 &&
          (roundNumber === 4
            ? self.id.endsWith("-1")
            : roundNumber !== 2 || self.id !== "bottom-soldier-2")
        const action =
          advance && cycleIndex === 0
            ? {
                type: "MOVE",
                direction: startingSide === "bottom" ? "UP" : "DOWN",
              }
            : { type: "WAIT" }
        return { ok: true, value: { action, soldierMemory: null } }
      },
    },
  })
  assert.equal(execution.kind, "completed")
  const { tuple, tupleId } = CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD
  const recorded = recordCurrentChronicleTestSupport({
    execution,
    metadata: {
      schemaVersion: "chronicle-v1.4",
      semanticTupleId: tupleId,
      semanticTuple: tuple,
    },
  })
  assert(recorded.ok)
  const result = createReplay(recorded.chronicle)
  assert(result.ok)
  return {
    projection: projectPublicChronicle(recorded.chronicle),
    states: [...result.replay.iterateReplay()].map(({ sequence, state }) => ({
      sequence,
      ...state,
    })),
  }
}
test("automatic selections, straight layers, one simultaneous sweep before contraction and a mutual draw", () => {
  const run = play()
  const { projection, states } = run
  assert.deepEqual(play().projection, projection)
  const events = projection.events
  const opening = states[0].board
  assert.equal(opening.soldiers.length, 16)
  for (const s of opening.soldiers)
    assert(
      s.position.x >= 0 &&
        s.position.x < 12 &&
        s.position.y >= 0 &&
        s.position.y < 12,
    )
  for (let r = 1; r <= 5; r++) {
    const calls = events.filter(
      (e) =>
        e.type === "CYCLE_STARTED" &&
        e.context.roundNumber + 4 * (e.context.phaseNumber - 1) === r,
    )
    const pair = [slot.bottomPlayerId, slot.topPlayerId]
    if (r % 2 === 0) pair.reverse()
    const expected = Array.from(
      { length: ((r - 1) % 4) + 1 },
      () => pair,
    ).flat()
    for (let i = 0; i < 12; i++)
      assert.deepEqual(
        calls
          .filter((e) => e.context.cycleIndex === i)
          .map((e) => e.context.actingPlayerId),
        expected,
      )
  }
  const contraction = events.findIndex((e) => e.type === "CONTRACTION_RESOLVED")
  const start = contraction - 6
  const batch = events[start].payload.batch
  assert.equal(batch.length, 6)
  const packed = game(
    {
      slot,
      setup: opening,
      match: { matchId: "match:cleanup" },
      bottom: "Blue",
      top: "Orange",
    },
    run,
  )
  assert.equal(packed.sweeps[start][0].length, 6)
  for (let i = start; i < contraction; i++) {
    const e = events[i]
    assert.equal(e.type, "SOLDIER_FELL")
    assert.equal(e.payload.reason, "NO_ADVANCE")
    assert.equal(e.payload.soldierId, batch[i - start])
    assert.deepEqual(e.payload.batch, batch)
    assert.equal(Boolean(packed.holds[i]), i === start)
    for (const id of batch) {
      const get = (n) => states[n].board.soldiers.find((s) => s.id === id)
      assert.equal(get(start - 1).status, "ACTIVE")
      assert.equal(get(i).status, "FALLEN")
      assert.equal(get(i).position, null)
    }
    assert(!states[i].outcome)
  }
  assert.equal(states[contraction].board.bounds.minX, 1)
  assert.equal(events.at(-1).type, "MATCH_ENDED")
  assert.deepEqual(states.at(-1).outcome, { type: "DRAW" })
  assert.equal(events.at(-2).payload.batch.length, 2)
  assert.doesNotMatch(
    JSON.stringify(projection),
    /strategyMemory|soldierMemory|objectivePayload|activationMemory/,
  )
})
