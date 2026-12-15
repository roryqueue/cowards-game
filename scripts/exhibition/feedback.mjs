// Only consume a public projection and its reconstructed public boards.
// Keep exact outcomes and count each Soldier's first departure from ACTIVE.
import assert from "node:assert/strict"
import { pairMatrix, rivalIds, calibratedBrief } from "./design.mjs"

const short = (id) =>
  id.replace("bottom-soldier-", "B").replace("top-soldier-", "O")
const moves = new Set([
  "MOVE_ADVANCED",
  "MOVE_BLOCKED",
  "PUSH_BLOCKED",
  "PUSH_RESOLVED",
  "TURN_RESOLVED",
  "SOLDIER_STONED",
  "SOLDIER_FELL",
  "CONTRACTION_RESOLVED",
])
const reasons = {
  BACKSTAB: "backstab",
  NO_ADVANCE: "noAdvance",
  BOARD_CONTRACTION: "contraction",
  PUSHED_OFF_BOARD: "pushedOff",
  MOVED_OFF_BOARD: "walkedOff",
  TURN_TO_STONE: "voluntaryStone",
}
const active = (board, side) =>
  board.soldiers.filter((s) => s.id.startsWith(side) && s.status === "ACTIVE")
    .length
function position(board) {
  return {
    bounds: [board.bounds.minX, board.bounds.maxX],
    terrain: board.terrainStones.map((p) => [p.x, p.y]),
    pieces: board.soldiers
      .filter((s) => s.position)
      .map((s) => [
        short(s.id),
        s.position.x,
        s.position.y,
        s.status === "STONE" ? "STONE" : s.facing,
      ]),
  }
}
function exchange(events, states, end) {
  // Include up to four recent Actions and their public consequences.
  const recent = events.slice(0, end.sequence + 1)
  const start =
    recent.filter((e) => e.type === "ACTION_EMITTED").slice(-4)[0]?.sequence ??
    0
  const sequence = recent
    .slice(start)
    .flatMap(({ sequence: n, type, payload: p }) => {
      if (type === "ACTION_EMITTED")
        return [
          [n, short(p.soldierId), p.action.type, p.action.direction ?? ""],
        ]
      if (!moves.has(type)) return []
      return [
        [
          n,
          p.soldierId ? short(p.soldierId) : "",
          type,
          p.targetSoldierId ? short(p.targetSoldierId) : (p.reason ?? ""),
        ],
      ]
    })
  return {
    event: end.sequence,
    phase: end.context.phaseNumber,
    round: end.context.roundNumber,
    before: position(states[Math.max(0, start - 1)].board),
    sequence,
  }
}
export function practiceEvidence(replay, side) {
  assert.equal(replay.mode, "public")
  const {
    projection: { events },
    states,
  } = replay
  const other = side === "bottom" ? "top" : "bottom"
  const gone = new Set(),
    losses = {
      backstab: 0,
      noAdvance: 0,
      contraction: 0,
      pushedOff: 0,
      walkedOff: 0,
      voluntaryStone: 0,
      other: 0,
    }
  const pushes = { successful: 0, blocked: 0 }
  const phases = [],
    exits = []
  for (const e of events) {
    const { type, payload: p, context: c, sequence: n } = e
    const own = p.soldierId?.startsWith(side)
    if (own && type === "PUSH_RESOLVED") pushes.successful++
    if (own && type === "PUSH_BLOCKED") pushes.blocked++
    if (
      (type === "SOLDIER_STONED" || type === "SOLDIER_FELL") &&
      !gone.has(p.soldierId)
    ) {
      gone.add(p.soldierId)
      if (own) losses[reasons[p.reason] ?? "other"]++
      exits.push({ own, event: e })
    }
    if (
      type === "MATCH_ENDED" ||
      (type === "ROUND_STARTED" && c.roundNumber === 1 && c.phaseNumber > 1)
    ) {
      const board = states[n].board
      phases.push({
        phase: phases.length + 1,
        own: active(board, side),
        opponent: active(board, other),
      })
    }
  }
  assert.equal(
    phases.at(-1).own + Object.values(losses).reduce((a, b) => a + b, 0),
    8,
  )
  const selected = [
    exits.find((x) => x.own),
    exits.find((x) => !x.own),
    exits.at(-1),
  ]
  return {
    losses,
    pushes,
    phases,
    moments: selected.map((x) =>
      x ? exchange(events, states, x.event) : null,
    ),
  }
}

export function authorPacket(rows, paired = false) {
  const calibrated = paired && rivalIds(true).includes(rows[0]?.b)
  const [first, second] = rivalIds(calibrated)
  if (paired) {
    const expected = pairMatrix("initial", calibrated).filter(
      (r) => r.a === rows[0]?.a,
    )
    assert.equal(expected.length, 4)
    const fields = ({ stage, arena, a, b, slot, bottom, top }) => ({
      stage,
      arena,
      a,
      b,
      slot,
      bottom,
      top,
    })
    assert.deepEqual(rows.map(fields), expected.map(fields))
  } else {
    assert.equal(rows.length, 8)
    assert.equal(new Set(rows.map((r) => r.a)).size, 1)
    assert(
      rows.every(
        (r) =>
          r.stage === "initial" && r.b === "cautious" && r.view && r.practice,
      ),
    )
    assert.equal(
      new Set(rows.map((r) => r.arena + "/" + r.slot.ordinal)).size,
      8,
    )
  }
  assert(rows.every((r) => r.practice && r.view))
  const starts = rows.map((r) => {
    const { losses, pushes, phases } = r.practice
    return {
      ...(paired ? { opponent: r.b } : {}),
      arena: r.arena,
      side: r.bottom === r.a ? "Blue" : "Orange",
      first: r.slot.initialInitiativePlayerId === "player:duel:a",
      outcome: r.result,
      status: r.status,
      violations: r.violations
        .map((v) => [v.player === "player:duel:a" ? "own" : "opponent", v.type])
        .slice(0, 3),
      losses,
      pushes,
      phases,
    }
  })
  // Break ties in schedule order. Prefer distinct starts and both arenas.
  const exchanges = []
  const axis = paired ? "opponent" : "arena"
  for (const [i, preferred, outcome] of paired
    ? [
        [0, second, "L"],
        [1, first, "W"],
        [2, null, "L"],
      ]
    : [
        [0, "smoke", "L"],
        [1, "standard-cross", "W"],
        [2, null, "L"],
      ]) {
    const available = rows.flatMap((r, j) =>
      r.status === "ok" &&
      r.practice.moments[i] &&
      !exchanges.some((c) => c.start === j + 1)
        ? [j]
        : [],
    )
    const j =
      available.find(
        (j) => starts[j][axis] === preferred && starts[j].outcome === outcome,
      ) ??
      available.find((j) => starts[j][axis] === preferred) ??
      available.find((j) => starts[j].outcome === outcome) ??
      available[0]
    if (j !== undefined)
      exchanges.push({ start: j + 1, ...rows[j].practice.moments[i] })
  }
  const packet = {
    format: "practice-2.5.0",
    opponent: "trained Cautious",
    legend:
      "Starts numbered 1–8 in array order. first = your initial initiative. Phase counts are ACTIVE after each Phase or at the end. Losses and Pushes are yours. B = Blue, O = Orange. Board bounds are inclusive on both axes. Pieces are [id,x,y,facing or STONE]. Sequence rows are [event,id,Action or effect,direction/target/reason]. Up to four Actions leading to a first own loss, a first opponent loss and a last loss in distinct starts.",
    starts,
    exchanges,
  }
  if (paired) {
    packet.format = calibrated
      ? "practice-" + calibratedBrief
      : "practice-2.6.0"
    delete packet.opponent
    packet.legend = packet.legend.replace("1–8", "1–4")
  }
  assert(
    Buffer.byteLength(JSON.stringify(packet, null, 2)) <= 32768,
    "Feedback limit exceeded",
  )
  return packet
}
