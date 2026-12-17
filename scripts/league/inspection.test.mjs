import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  duelSlot,
  PERSONAL_OPPONENT,
} from "@cowards/spec"
import { runUnrankedMatchV119 } from "@cowards/engine/unranked-match"
import { recordCurrentChronicleTestSupport } from "@cowards/replay/test/current-recording"
import { projectPublicChronicle } from "@cowards/replay"
import { inspectActivation } from "../../apps/web/app/workshop/activation-inspection.ts"
import { parsePracticeChronicle } from "../../apps/web/app/matches/replay-ready.ts"
import { author } from "./actions.mjs"
import {
  prepare,
  open,
  read,
  write,
  state,
  statePath,
  turnPath,
  seats,
} from "./store.mjs"

const uuid = "00000000-1111-2222-3333-444444444444"
const revision =
  "strategy-revision:workshop:typescript:structured-v1:stone-cover-v1:" +
  "a".repeat(64)
const secret =
  /private-(top|bottom)|signal|acceptedOrderCount|strategyMemory|soldierMemory|objectivePayload/
const privateOptions = { includeObjective: true, includeMemory: true }
function fixture(
  top,
  training = false,
  recordPracticeSelection = true,
  earlyEnd = false,
) {
  const ordinal = top ? 3 : 0
  const { seed, bottomPlayerId, topPlayerId, initialInitiativePlayerId } =
    duelSlot(ordinal)
  const player = (id) =>
    training
      ? id
      : id === "player:duel:a"
        ? "player:workshop-local"
        : PERSONAL_OPPONENT
  const matchId =
    "match:match-set:workshop:practice:" +
    (training ? "duel-v1:" + uuid + ":" + ordinal : uuid + ":0")
  const execution = runUnrankedMatchV119({
    matchId,
    seed,
    recordPracticeSelection,
    arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (a) => a.id === "arena:smoke:v1",
    ),
    bottomPlayerId: player(bottomPlayerId),
    topPlayerId: player(topPlayerId),
    bottomStrategyRevisionId: revision,
    topStrategyRevisionId: revision,
    initialInitiativePlayerId: player(initialInitiativePlayerId),
    runtime: {
      selectActivations({ mySoldiers, roundNumber, startingSide }) {
        const active = mySoldiers.filter((s) => s.status === "ACTIVE")
        const order = { soldierId: active.at(-1).id }
        if (roundNumber === 1)
          order.objective = { targetX: 5, targetY: 5, signal: 0 }
        if (roundNumber === 3) order.soldierId = "wrong"
        return {
          ok: true,
          value: {
            activationOrders: [order],
            strategyMemory: [null, "private-" + startingSide, false, 42, null][
              roundNumber
            ],
          },
        }
      },
      runSoldierBrain({ cycleIndex, self, startingSide }) {
        if (earlyEnd) {
          // Orange survives the first Round. Blue runs out before Orange's
          // last selected Soldier in Round 4 reaches its first Cycle.
          const advance =
            startingSide === "top" &&
            self.id.endsWith("-8") &&
            self.position.y === 0
          return {
            ok: true,
            value: {
              action: advance
                ? { type: "MOVE", direction: "DOWN" }
                : startingSide === "top" && self.id.endsWith("-8")
                  ? { type: "TURN", direction: "DOWN" }
                  : { type: "TURN_TO_STONE" },
              soldierMemory: cycleIndex,
            },
          }
        }
        if (self.id.endsWith("-4"))
          return {
            ok: false,
            violation: {
              type: "INVALID_OUTPUT",
              message: "private-" + startingSide,
            },
          }
        return {
          ok: true,
          value: {
            action:
              cycleIndex < 6
                ? { type: "TURN", direction: "UP" }
                : { type: "TURN_TO_STONE" },
            soldierMemory: [
              "private-" + startingSide,
              0,
              false,
              "",
              [],
              {},
              null,
            ][cycleIndex],
          },
        }
      },
    },
  })
  assert.equal(execution.kind, "completed")
  const authority = CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD
  const recording = recordCurrentChronicleTestSupport({
    execution,
    metadata: {
      schemaVersion: "chronicle-v1.4",
      semanticTupleId: authority.tupleId,
      semanticTuple: authority.tuple,
    },
  })
  assert.equal(recording.ok, true)
  const stored = parsePracticeChronicle(matchId, recording.chronicle)
  const trace = (options) =>
    inspectActivation(stored, player("player:duel:a"), { matchId, ...options })
  return { stored, trace, matchId, seed }
}
for (const top of [false, true])
  test(
    "owner trace follows interleaving and preserves JSON on " +
      (top ? "top" : "bottom"),
    () => {
      const side = top ? "top" : "bottom"
      const { trace, stored } = fixture(top)
      assert.doesNotMatch(
        JSON.stringify(projectPublicChronicle(stored.artifact)),
        secret,
      )
      assert.doesNotMatch(JSON.stringify(trace()), secret)
      const first = trace(privateOptions)
      assert.equal(first.startingSide, side)
      assert.equal(first.selected.activation, top ? 2 : 1)
      assert.equal(first.objectivePayload.signal, 0)
      assert.deepEqual(first.selection.strategyMemory, {
        before: null,
        after: "private-" + side,
      })
      const values = [null, "private-" + side, 0, false, "", [], {}, null]
      assert.equal(first.cycles.length, 7)
      for (const [i, c] of first.cycles.entries()) {
        assert.deepEqual(c.observation.soldierMemory, {
          before: values[i],
          after: values[i + 1],
        })
        assert.equal(c.observation.cells.length, 25)
        assert.equal(c.observation.board.soldiers.length, 16)
        assert.equal(stored.artifact.events[c.sequence].type, "CYCLE_STARTED")
        assert.equal(
          c.resolution[0].type,
          i === 6 ? "SOLDIER_STONED" : "TURN_RESOLVED",
        )
      }
      assert.equal(first.end.reason, "SOLDIER_STONED")
      assert.doesNotMatch(
        JSON.stringify(first),
        new RegExp("private-" + (top ? "bottom" : "top")),
      )
      const second = trace({ round: 2, ...privateOptions })
      assert.deepEqual(second.selection.accepted, [side + "-soldier-7"])
      assert.deepEqual(second.selection.automatic, [side + "-soldier-1"])
      assert.equal(second.objective, "absent")
      const filled = trace({
        soldier: side + "-soldier-1",
        cycle: 2,
        ...privateOptions,
      })
      assert.equal(filled.objective, "absent")
      assert.equal(filled.cycles.length, 1)
      assert.equal(filled.cycles[0].observation.soldierMemory.after, 0)
      const violation = trace({ round: 3, ...privateOptions })
      assert.equal(violation.selection.violation, "INVALID_OUTPUT")
      assert.deepEqual(violation.selection.accepted, [])
      assert.equal(violation.selection.automatic.length, 3)
      assert.deepEqual(violation.selection.strategyMemory, {
        before: false,
        after: false,
      })
      const skipped = trace({ soldier: side + "-soldier-4", ...privateOptions })
      assert.equal(skipped.cycles[0].action, undefined)
      assert.equal(skipped.cycles[0].violation, "INVALID_OUTPUT")
      assert.deepEqual(skipped.cycles[0].observation.soldierMemory, {
        before: null,
        after: null,
      })
      assert.equal(
        trace({
          soldier: (top ? "bottom" : "top") + "-soldier-1",
          ...privateOptions,
        }),
        null,
      )
      assert.equal(trace({ matchId: "wrong", ...privateOptions }), null)
      assert.equal(
        trace({
          phase: 1,
          round: 1,
          activation: top ? 1 : 2,
          ...privateOptions,
        }),
        null,
      )
    },
  )
test("pre-inspector recording retains its public replay and unknown prefix and initial memory", () => {
  const old = fixture(false, false, false)
  const current = fixture(false)
  assert.deepEqual(
    projectPublicChronicle(old.stored.artifact),
    projectPublicChronicle(current.stored.artifact),
  )
  const before = JSON.stringify(old.stored.artifact)
  const first = old.trace(privateOptions)
  assert.equal(first.selection.accepted, null)
  assert.equal(first.selection.automatic, null)
  assert.equal(first.selection.strategyMemory.before, undefined)
  assert.equal(first.cycles[0].observation.soldierMemory.before, undefined)
  assert.equal(
    first.cycles[1].observation.soldierMemory.before,
    "private-bottom",
  )
  assert.equal(first.objectivePayload.signal, 0)
  assert.equal(JSON.stringify(old.stored.artifact), before)
})
test("training practice stays with this turn even for matching team revisions", async (t) => {
  const parent = mkdtempSync(join(tmpdir(), "private-activation-"))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const dir = parent + "/rehearsal"
  prepare(dir, true, true, true)
  write(statePath(dir), { ...state(dir), connected: seats })
  open(dir)
  const { matchId, seed, stored } = fixture(true, true)
  const path = turnPath(dir, 1, "a")
  const turn = read(path)
  const slot = {
    local: true,
    id: matchId,
    matchId,
    opponent: "cautious",
    revision,
    opponentRevisionId: revision,
    seed,
    arena: "smoke",
    startingSide: "top",
    initialInitiative: "second",
  }
  write(path, { ...turn, practice: [slot] })
  writeFileSync(
    dir + "/private/" + uuid + ".json.gz",
    gzipSync(JSON.stringify(stored.artifact)),
  )
  const owner = author(dir, "a", 1),
    rival = author(dir, "b", 1)
  for (const call of [owner, rival]) await call("start")
  const args = { matchId, ...privateOptions }
  const result = await owner("inspect_activation", args)
  assert.equal(result.selection.strategyMemory.after, "private-top")
  assert.doesNotMatch(JSON.stringify(result), /private-bottom/)
  assert.doesNotMatch(
    JSON.stringify(
      await owner("replay", { matchId, sequence: result.cycles[0].sequence }),
    ),
    secret,
  )
  await assert.rejects(rival("inspect_activation", args), /completed practice/)
  await assert.rejects(
    owner("inspect_activation", {
      ...args,
      matchId: matchId.slice(0, -1) + "2",
    }),
  )
  await assert.rejects(owner("inspect_activation", { ...args, seat: "b" }))
  assert.equal((await owner("status")).practiceUsed, 1)
  write(path, { ...read(path), practice: [{ ...slot, revision: "wrong" }] })
  await assert.rejects(owner("inspect_activation", args), /unavailable/)
})

test("an Advance and a selected Soldier with no call both survive inspection", () => {
  const { trace } = fixture(true, false, true, true)
  const first = trace(privateOptions)
  assert.equal(first.advanced, true)
  assert.equal(first.cycles[0].resolution[0].type, "MOVE_ADVANCED")
  assert.equal(first.cycles[1].advanced, false)
  assert.equal(first.cycles[1].observation.soldierMemory.before, 0)
  const last = first.slots.at(-1)
  const skipped = trace({
    phase: last.phase,
    round: last.round,
    activation: last.activation,
    ...privateOptions,
  })
  assert.equal(skipped.end.reason, "MATCH_ENDED")
  assert.deepEqual(skipped.cycles, [])
  assert.equal(skipped.objective, "no call")
  assert.equal(skipped.objectivePayload, undefined)
})
