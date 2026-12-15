import assert from "node:assert/strict"
import { test } from "node:test"
import {
  inspectContractions,
  leaders,
  sample,
  practiceSplit,
} from "./contraction.mjs"

test("a shrink removes ACTIVE and STONE together and charges only the new loss", () => {
  const piece = (side, n, x, y, status = "ACTIVE") => ({
    id: side + "-soldier-" + n,
    position: { x, y },
    status,
  })
  const middle = piece("top", 1, 5, 5)
  const edge = piece("bottom", 1, 4, 5)
  const survivors = [middle, piece("bottom", 2, 6, 6)]
  const before = [...survivors, edge, piece("top", 2, 5, 7, "STONE")]
  const states = [before, before, survivors, survivors, survivors].map(
    (soldiers) => ({ board: { soldiers } }),
  )
  const events = [
    { type: "MATCH_STARTED" },
    { type: "ACTIVATION_STARTED", payload: { soldierId: middle.id } },
    { type: "CONTRACTION_RESOLVED", context: { phaseNumber: 5 } },
    { type: "SOLDIER_FELL" },
    { type: "MATCH_ENDED" },
  ].map((e, sequence) => ({ ...e, sequence }))
  const view = {
    frames: [0, 2, 3, 4].map((i) => [i, "event", 5]),
    bottom: "Sol",
    top: "Astra",
  }
  const replay = { mode: "public", states, projection: { events } }
  const trace = inspectContractions(replay, view)
  assert.deepEqual(trace.centralStarts, [0, 1])
  assert.deepEqual(trace.first, [0, 0])
  assert.deepEqual(trace.cuts, [
    {
      phase: 5,
      event: 2,
      before: [2, 1],
      after: [1, 1],
      center: [1, 1],
      vacant: 2,
      lost: [1, 0],
    },
  ])
  assert.deepEqual(
    trace.frames.map((f) => f.n),
    [0, 2, 4],
  )
  const row = {
    a: "a1",
    bottom: "b1",
    trace,
    view,
    result: "W",
    practice: { losses: { contraction: 0 } },
    rival: { losses: { contraction: 1 } },
  }
  assert.equal(sample(row).winner, 1)
  assert.equal(sample({ ...row, result: "D" }).winner, null)
  assert.throws(() => sample({ ...row, bottom: "a1" }))
  assert.throws(() => inspectContractions({ ...replay, mode: "private" }, view))
})

test("full one-team centers can include STONE, never ties, vacancies or an opposing ACTIVE", () => {
  const row = (center, vacant, winner) => ({
    stage: "initial",
    opponent: "r2",
    winner,
    cuts: [{ phase: 2, center, vacant }],
  })
  const matches = [
    row([0, 1], 0, 1),
    row([4, 0], 0, null),
    row([0, 2], 1, 0),
    row([3, 1], 0, 0),
    row([0, 0], 0, 1),
    row([1, 1], 0, null),
    { ...row([1, 0], 0, 0), stage: "final" },
    { ...row([3, 0], 0, 0), opponent: "r1" },
  ]
  const [full, other] = practiceSplit(matches, "r2")
  assert.deepEqual(full, { ahead: 1, draw: 1, behind: 0, tie: 0, early: 0 })
  assert.deepEqual(other, { ahead: 1, draw: 0, behind: 1, tie: 0, early: 0 })
})

test("a brief central visit counts and a Backstab links to the visible STONE event", () => {
  const position = { x: 5, y: 6 }
  const states = [null, "ACTIVE", "STONE", "STONE", "STONE"].map((status) => ({
    board: {
      soldiers: status ? [{ id: "bottom-soldier-1", position, status }] : [],
    },
  }))
  const events = [
    "MATCH_STARTED",
    "MOVE_ADVANCED",
    "BACKSTAB_RESOLVED",
    "SOLDIER_STONED",
    "MATCH_ENDED",
  ].map((type, sequence) => ({ type, sequence }))
  const trace = inspectContractions(
    { mode: "public", states, projection: { events } },
    { frames: [0, 1, 3, 4].map((n) => [n, "event", 1]) },
  )
  assert.deepEqual(trace.first, [1, null])
  assert.deepEqual(
    trace.frames.map((f) => f.center),
    [
      [0, 0],
      [1, 0],
      [0, 0],
      [0, 0],
    ],
  )
  assert.deepEqual(trace.cuts, [])
})

test("Phase 2 counts keep ties, draws and early endings distinct", () => {
  const matches = [0, 1, null].map((winner) => ({
    winner,
    cuts: [{ phase: 2, center: [0, 2], after: [7, 3] }],
  }))
  matches.push(
    { winner: 1, cuts: [{ phase: 2, center: [2, 1], after: [1, 2] }] },
    { winner: 0, cuts: [{ phase: 2, center: [1, 1], after: [7, 7] }] },
    { winner: 1, cuts: [] },
  )
  assert.deepEqual(leaders(matches, "center"), {
    ahead: 1,
    draw: 1,
    behind: 2,
    tie: 1,
    early: 1,
  })
  assert.deepEqual(leaders(matches, "after"), {
    ahead: 2,
    draw: 1,
    behind: 1,
    tie: 1,
    early: 1,
  })
})
