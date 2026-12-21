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
import { practiceReport } from "../../apps/web/app/workshop/practice-report.ts"
import { queryReplay } from "../../apps/web/app/workshop/replay-query.ts"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
} from "../../apps/web/app/matches/replay-ready.ts"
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
const relative = revision.replace("typescript:", "typescript:relative-v1:")
const secret =
  /private-(top|bottom)|signal|acceptedOrderCount|strategyMemory|soldierMemory|objectivePayload/
const privateOptions = { includeObjective: true, includeMemory: true }
function fixture(
  top,
  training = false,
  recordPracticeSelection = true,
  earlyEnd = false,
  variant = "",
  recordingId = uuid,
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
    (training ? "duel-v1:" + recordingId + ":" + ordinal : recordingId + ":0")
  const modern = relative.replace("relative-v1:", "author-v1:relative-v1:")
  const execution = runUnrankedMatchV119({
    matchId,
    seed,
    recordPracticeSelection,
    arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (a) => a.id === "arena:smoke:v1",
    ),
    bottomPlayerId: player(bottomPlayerId),
    topPlayerId: player(topPlayerId),
    bottomStrategyRevisionId:
      variant === "author"
        ? modern
        : variant === "relative"
          ? relative
          : revision,
    topStrategyRevisionId:
      variant === "author"
        ? modern
        : variant === "relative"
          ? relative
          : variant === "opponent"
            ? revision.replace(/a{64}/, "b".repeat(64))
            : revision,
    initialInitiativePlayerId: player(initialInitiativePlayerId),
    runtime: {
      selectActivations({ mySoldiers, roundNumber, startingSide }) {
        const active = mySoldiers.filter((s) => s.status === "ACTIVE")
        const order = { soldierId: active.at(-1).id }
        if (roundNumber === 1)
          order.objective = {
            targetX: variant === "relative" ? 2 : 5,
            targetY: 5,
            signal: 0,
          }
        if (startingSide === "bottom" && roundNumber === 1) {
          if (variant === "objective") order.objective.signal = 1
          if (variant === "selection") order.soldierId = active[0].id
        }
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
              variant === "author" && cycleIndex === 1
                ? { type: "WAIT" }
                : cycleIndex < 6
                  ? {
                      type: "TURN",
                      direction:
                        variant === "action" && startingSide === "bottom"
                          ? "RIGHT"
                          : "UP",
                    }
                  : { type: "TURN_TO_STONE" },
            ...(variant === "author" &&
              cycleIndex === 0 && { activationMemory: "private-scratch" }),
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
for (const mode of ["global", "relative"])
  test(
    mode +
      " training practice stays with this turn even for matching team revisions",
    async (t) => {
      const parent = mkdtempSync(join(tmpdir(), "private-activation-"))
      t.after(() => rmSync(parent, { recursive: true, force: true }))
      const dir = parent + "/rehearsal"
      prepare(dir, true, true, true)
      write(statePath(dir), { ...state(dir), connected: seats })
      open(dir)
      const { matchId, seed, stored } = fixture(true, true, true, false, mode)
      const path = turnPath(dir, 1, "a")
      const turn = read(path)
      const slot = {
        local: true,
        id: matchId,
        matchId,
        opponent: "cautious",
        revision: mode === "relative" ? relative : revision,
        opponentRevisionId: mode === "relative" ? relative : revision,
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
      const summary = await owner("result", { slot: 1 })
      assert.equal(summary.practiceCoverage.top.second, 1)
      assert.equal((await rival("status")).practiceCoverage.top.second, 0)
      assert.doesNotMatch(JSON.stringify(summary.followUps), secret)
      for (const { tool, args } of summary.followUps) {
        assert.equal(args.matchId, matchId)
        assert.equal(args.before, undefined)
        const response = await owner(tool, args)
        assert.doesNotMatch(JSON.stringify(response), secret)
        await assert.rejects(rival(tool, args))
      }
      const args = { matchId, ...privateOptions }
      const report = await owner("practice_diagnostics", { matchId })
      assert.equal(report.current.startingSide, "top")
      assert.equal(report.current.soldierChanges.count, 49)
      assert.doesNotMatch(JSON.stringify(report), secret)
      const request = {
        matchId,
        phase: 1,
        round: 1,
        activation: 2,
        soldier: "top-soldier-8",
        team: "Orange",
        action: "TURN",
        outcome: "turned",
        eventType: "TURN_RESOLVED",
        limit: 2,
      }
      const page = await owner("query_replay", request)
      assert.equal(page.total, 6)
      assert.equal(page.nextOffset, 2)
      assert.doesNotMatch(JSON.stringify(page), secret)
      await assert.rejects(rival("query_replay", request), /released Matches/)
      await assert.rejects(
        rival("practice_diagnostics", { matchId }),
        /completed practice/,
      )
      await assert.rejects(
        owner("practice_diagnostics", {
          matchId,
          before: matchId.slice(0, -1) + "0",
        }),
        /completed practice/,
      )
      await assert.rejects(owner("query_replay", { ...request, limit: 25 }))
      await assert.rejects(
        owner("query_replay", { ...request, includeMemory: true }),
      )
      const result = await owner("inspect_activation", args)
      if (mode === "relative") {
        assert.equal(result.perspective, "top")
        assert.equal(summary.perspective, "top")
        assert.equal(report.current.perspective, "top")
        assert.deepEqual(result.objectivePayload, {
          targetX: 2,
          targetY: 5,
          signal: 0,
        })
        assert.equal(result.cycles[0].action.direction, "UP")
        assert.equal(result.cycles[0].observation.cells[12].absoluteY, 11)
        const local = await owner("query_replay", {
          ...request,
          perspective: "top",
          direction: "UP",
        })
        assert.equal(local.total, 6)
        assert.equal(page.events[0].direction, "DOWN")
        assert.equal(local.events[0].sequence, page.events[0].sequence)
        assert.equal(
          summary.followUps.find((s) => s.tool === "inspect_activation").args
            .soldier,
          "top-soldier-8",
        )
        const link = summary.followUps.find((s) => s.tool === "replay")
        const view = await owner(link.tool, link.args)
        assert.equal(view.events[0].soldier, "top-soldier-8")
        assert.equal(view.perspective, "top")
        assert.equal(view.sequence, result.cycles[0].resolution[0].sequence)
        assert.match(view.events[0].fact, /facing up/)
      } else {
        assert.equal(result.selection.strategyMemory.after, "private-top")
        assert.doesNotMatch(JSON.stringify(result), /private-bottom/)
      }
      assert.doesNotMatch(
        JSON.stringify(
          await owner("replay", {
            matchId,
            sequence: result.cycles[0].sequence,
          }),
        ),
        secret,
      )
      await assert.rejects(
        rival("inspect_activation", args),
        /completed practice/,
      )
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
      await assert.rejects(
        owner("practice_diagnostics", { matchId }),
        /unavailable/,
      )
      await assert.rejects(owner("query_replay", request), /unavailable/)
    },
  )

test("a seat gets paired public anchors automatically and private setups only by request", async (t) => {
  const parent = mkdtempSync(join(tmpdir(), "seat-comparison-"))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const dir = parent + "/rehearsal"
  prepare(dir, true, true, true)
  write(statePath(dir), { ...state(dir), connected: seats })
  open(dir)
  const path = turnPath(dir, 1, "a")
  const practice = ["", "objective"].map((variant, index) => {
    const id = String(index) + uuid.slice(1)
    const { matchId, seed, stored } = fixture(
      false,
      true,
      true,
      false,
      variant,
      id,
    )
    writeFileSync(
      dir + "/private/" + id + ".json.gz",
      gzipSync(JSON.stringify(stored.artifact)),
    )
    return {
      local: true,
      id: matchId,
      matchId,
      seed,
      revision,
      opponent: "cautious",
      opponentRevisionId: revision,
      arena: "smoke",
      startingSide: "bottom",
      initialInitiative: "first",
    }
  })
  write(path, { ...read(path), practice })
  const owner = author(dir, "a", 1)
  const rival = author(dir, "b", 1)
  for (const call of [owner, rival]) await call("start")
  const result = await owner("result", { slot: 2 })
  assert.doesNotMatch(JSON.stringify(result), secret)
  assert.equal(result.comparison.decision.kind, "objective")
  assert.deepEqual(
    result.comparison.replays,
    practice.map(({ matchId }) => ({
      matchId,
      sequence: 6,
      perspective: result.perspective,
    })),
  )
  const { matchId, sequence } = result.comparison.replays[1]
  const request = { matchId, sequence, ...privateOptions }
  const window = await owner("replay", result.comparison.replays[1])
  assert.deepEqual(window.playgroundPreview, { setup: request, preview: true })
  assert.doesNotMatch(JSON.stringify(window), secret)
  assert.equal(
    (await owner("replay", { matchId })).playgroundPreview,
    undefined,
  )
  const setup = await owner("practice_setup", request)
  assert.equal(setup.setup.objective.signal, 1)
  assert.equal(setup.revisionId, revision)
  await assert.rejects(rival("practice_setup", request))
  await assert.rejects(owner("practice_setup", { ...request, sequence: 0 }))
  await assert.rejects(owner("practice_setup", { matchId, sequence }))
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

const local = "player:workshop-local"
test("hand count of recorded calls, slots and endings including partial historical coverage", () => {
  const { stored } = fixture(false)
  const { current: c } = practiceReport(stored, local)
  // Blue orders by Round: 8, 7+fill 1, violation fills 2/3/4, 6+fill 5.
  // Soldier 4 violates on call one. Six make seven calls and one makes six.
  // The Match ends before the last Soldier can take a seventh turn.
  assert.deepEqual(c.explicit, { count: 3, known: 8, total: 8, first: 4 })
  assert.deepEqual(c.filled, { count: 5, known: 8, total: 8, first: 94 })
  assert.deepEqual(c.delivered, { count: 1, known: 8, total: 8, first: 6 })
  assert.deepEqual(c.distinctSignals, {
    count: 1,
    known: 1,
    total: 1,
    first: 6,
  })
  assert.deepEqual(c.commanderChanges, {
    count: 3,
    known: 4,
    total: 4,
    first: 1,
  })
  assert.deepEqual(c.soldierChanges, {
    count: 48,
    known: 49,
    total: 49,
    first: 6,
  })
  assert.deepEqual(c.withoutAdvance, {
    count: 7,
    known: 7,
    total: 7,
    first: 71,
  })
  assert.deepEqual(c.cycles, [
    { cycles: 1, slots: 1, first: 266 },
    { cycles: 6, slots: 1, first: 470 },
    { cycles: 7, slots: 6, first: 4 },
  ])
  assert.doesNotMatch(JSON.stringify(c), secret)
  const old = fixture(false, false, false).stored
  const historical = practiceReport(old, local, stored)
  assert.equal(historical.current.commanderChanges.known, 3)
  assert.equal(historical.current.soldierChanges.known, 41)
  assert.equal(historical.current.filled.known, 3)
  assert.equal(historical.comparison.partial, true)
  assert.equal(historical.comparison.decision, null)
  const skipped = practiceReport(
    fixture(true, false, true, true).stored,
    local,
  ).current
  assert.deepEqual(skipped.noCall, { count: 1, known: 9, total: 9, first: 322 })
  assert.equal(skipped.cycles[0].cycles, 0)
  assert.equal(skipped.delivered.total, skipped.noCall.total - 1)
})
test("aligned comparisons distinguish private delivery, selection and Action from public board changes", () => {
  const run = (variant) => fixture(false, false, true, false, variant).stored
  const a = run(""),
    b = run("objective")
  const report = practiceReport(b, local, a)
  assert.deepEqual(report.comparison.decision, {
    kind: "objective",
    phase: 1,
    round: 1,
    activation: 1,
    cycle: 1,
    before: 6,
    after: 6,
  })
  assert.equal(report.comparison.board, null)
  assert.doesNotMatch(JSON.stringify(report), secret)
  const page = (stored, offset) =>
    queryReplay(buildReadyReplayFromStoredChronicle(stored, {}), {
      matchId: stored.metadata.matchId,
      offset,
      limit: 7,
    })
  const first = buildReadyReplayFromStoredChronicle(a, {})
  const second = buildReadyReplayFromStoredChronicle(b, {})
  assert.deepEqual(first.projection, second.projection)
  assert.deepEqual(first.states, second.states)
  assert.deepEqual(page(a, 7), page(b, 7))
  assert.deepEqual(practiceReport(a, local, a).comparison, {
    decision: null,
    board: null,
    partial: false,
  })
  assert.equal(
    practiceReport(run("selection"), local, a).comparison.decision.kind,
    "selection",
  )
  const change = practiceReport(run("action"), local, a).comparison
  assert.equal(change.decision.kind, "Action")
  assert.equal(change.board.before, 9)
  assert.equal(change.board.after, 9)
  assert.throws(() => practiceReport(run("opponent"), local, a), /Unmatched/)
})
test("only recorded author observations expose feedback, in program axes, with opt-in memory", () => {
  const { stored, trace } = fixture(true, false, true, false, "author")
  assert.doesNotMatch(
    JSON.stringify(projectPublicChronicle(stored.artifact)),
    /lastAction|activationMemory|private-scratch|selectionFacts/,
  )
  assert.doesNotMatch(
    JSON.stringify(trace()),
    /activationMemory|private-scratch/,
  )
  assert.equal(trace().selection.facts.requiredActivations, 1)
  const cycles = trace(privateOptions).cycles
  assert.deepEqual(cycles[1].action, { type: "WAIT" })
  assert.deepEqual(cycles[2].observation.lastAction, {
    action: { type: "WAIT" },
    result: "WAITED",
  })
  assert.equal(cycles[0].observation.lastAction, null)
  assert.equal(cycles[0].observation.clock.cyclesRemaining, 12)
  assert.deepEqual(cycles[1].observation.lastAction, {
    action: { type: "TURN", direction: "UP" },
    result: "TURNED",
  })
  assert.deepEqual(cycles[1].observation.activationMemory, {
    before: "private-scratch",
    after: "private-scratch",
  })
  assert.doesNotMatch(
    JSON.stringify(fixture(true).trace(privateOptions)),
    /lastAction|activationMemory|clock/,
  )
})

test("an opted-in Cycle rebuilds its Soldier input including zero, WAIT and private memory", async () => {
  const { practiceSetup } =
    await import("../../apps/web/app/workshop/activation-inspection.ts")
  const { playgroundInput } = await import("@cowards/engine")
  for (const top of [true, false])
    for (const training of [true, false]) {
      const { matchId, trace, stored } = fixture(
        top,
        training,
        true,
        false,
        "author",
      )
      const owner = training ? "player:duel:a" : "player:workshop-local"
      const data = trace(privateOptions)
      const call = data.cycles[2]
      const args = { matchId, sequence: call.sequence, ...privateOptions }
      const result = practiceSetup(stored, owner, args)
      assert.equal(result.preview, true)
      const { input } = playgroundInput(result.setup, {
        callbacks: "author-v1",
        coordinateMode: "relative-v1",
        orderContract: "structured-v1",
        visibility: "stone-cover-v1",
      })
      assert.deepEqual(input.awarenessGrid.cells, call.observation.cells)
      assert.equal(input.self.ownerPlayerId, owner)
      assert.equal(input.self.id, data.selected.soldier)
      assert.equal(input.soldierMemory, 0)
      assert.equal(input.activationMemory, "private-scratch")
      assert.equal(input.lastAction.result, "WAITED")
      assert.equal(input.cycleIndex, 2)
      assert.equal(input.objective.signal, 0)
      assert.deepEqual(input.objective, data.objectivePayload)
      assert.deepEqual(
        practiceSetup(stored, owner, {
          ...args,
          sequence: call.resolution[0].sequence,
        }),
        result,
      )
      assert.equal(
        practiceSetup(stored, owner, { ...args, includeMemory: false }),
        null,
      )
      assert.equal(
        practiceSetup(stored, owner, { ...args, includeObjective: false }),
        null,
      )
      assert.equal(practiceSetup(stored, owner, { ...args, sequence: 0 }), null)
      assert.equal(
        practiceSetup(stored, owner, { ...args, sequence: call.sequence + 1 }),
        null,
      )
      assert.equal(
        practiceSetup(stored, "player:opponent:personal", args),
        null,
      )
    }
  const old = fixture(false, false, false)
  assert.equal(
    practiceSetup(old.stored, "player:workshop-local", {
      matchId: old.matchId,
      sequence: old.trace().cycles[0].sequence,
      ...privateOptions,
    }),
    null,
  )
})

test("offline Cinematic uses the public boards, omits WAITs and preserves their exact positions", async () => {
  const { leagueViewer } = await import("./viewer.mjs")
  const rows = [false, true].map((top) => {
    const { stored } = fixture(top, true, true, false, "author")
    return {
      replay: buildReadyReplayFromStoredChronicle(stored, {}),
      bottom: top ? "Sol" : "Astra",
      top: top ? "Astra" : "Sol",
      art: { bottom: top ? "Sol" : "Astra", top: top ? "Astra" : "Sol" },
    }
  })
  const html = leagueViewer(rows)
  assert.doesNotMatch(html, secret)
  assert.doesNotMatch(
    html,
    /strategySource|awarenessGrid|ownerPrivate|privateRef|objectivePayload/i,
  )
  const { games, sprites } = JSON.parse(
    html.split("sprites, study } = ")[1].split("\n")[0],
  )
  for (const [index, g] of games.entries()) {
    const { states, timeline } = rows[index].replay
    // The fixture explicitly waits in Cycle index 1. Public play records
    // only the equivalent TURN. Never infer or export private intent.
    assert.doesNotMatch(html, /WAIT|waited/)
    const waits = timeline.filter(
      (e) => e.type === "TURN_RESOLVED" && e.cycle === 1,
    )
    assert(waits.length > 1)
    for (const { sequence } of waits) {
      assert(g.frames.some((f) => f[0] === sequence && f[8] === -1))
      assert(!g.holds[sequence])
    }
    const frames = [...g.frames, ...g.extra].sort((a, b) => a[0] - b[0])
    assert.deepEqual(
      frames.map((f) => f[0]),
      timeline.map((e) => e.sequence),
    )
    assert(g.holds[0] && g.holds[states.at(-1).sequence])
    assert.equal(sprites["Blue" + g.art[0]].length, 8)
    assert.equal(sprites["Orange" + g.art[1]].length, 8)
  }
  assert.deepEqual(games[0].art, games[1].art.toReversed())
  assert.throws(() =>
    leagueViewer([
      { ...rows[0], replay: { ...rows[0].replay, mode: "owner" } },
    ]),
  )
})
