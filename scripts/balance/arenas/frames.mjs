// Allowlist display data from the public replay only. Store one compact board
// per visible event so seeking is independent of the previous playhead.
import assert from "node:assert/strict"
import {
  advanceTrack,
  chanceCaption,
} from "../../../apps/web/app/matches/[matchId]/replay/last-chance.ts"
import { reactionFor } from "../../../apps/web/app/matches/[matchId]/replay/reactions.ts"
import { cinematicStops } from "../../../apps/web/app/matches/[matchId]/replay/cinematic.ts"
import { laneChange } from "./lanes.mjs"
const label = (id) =>
  id.replace("bottom-soldier-", "Blue ").replace("top-soldier-", "Orange ")
function description({ type, payload: p }, row) {
  const who = p.soldierId ? label(p.soldierId) : ""
  const reason =
    typeof p.reason === "string" ? " · " + p.reason.replaceAll("_", " ") : ""
  switch (type) {
    case "MATCH_STARTED":
      return "Opening position"
    case "PUSH_RESOLVED":
      return (
        who +
        " pushes " +
        label(p.targetSoldierId) +
        (p.pushedOffBoard ? " off the edge" : "")
      )
    case "PUSH_BLOCKED":
      return who + " · Push blocked"
    case "MOVE_BLOCKED":
      return who + " · Move blocked"
    case "MOVE_ADVANCED":
      return (
        who +
        (p.advanceCredit === false ? " returns " : " advances ") +
        p.direction.toLowerCase() +
        (p.advanceCredit === false ? " · No credit for this MOVE" : "")
      )
    case "TURN_RESOLVED":
      return who + " turns " + (p.direction ?? p.facing ?? "").toLowerCase()
    case "SOLDIER_STONED":
      return who + " → STONE" + reason
    case "SOLDIER_FELL":
      return p.reason === "NO_ADVANCE"
        ? who +
            " · No Advance → FALLEN with all uncredited selections at Round end."
        : who + " falls" + reason
    case "CONTRACTION_RESOLVED":
      return "Contraction · " + (12 - 2 * p.bounds.minX) + " squares across"
    case "MATCH_ENDED":
      return p.type === "DRAW"
        ? "Draw"
        : (p.winnerPlayerId === row.slot.bottomPlayerId ? "Blue" : "Orange") +
            " wins"
  }
}
export const directions = ["UP", "RIGHT", "DOWN", "LEFT"]
export function encode(board, row, stonePoses = []) {
  const inset = board.bounds.minX
  assert.deepEqual(board.bounds, {
    minX: inset,
    minY: inset,
    maxX: 11 - inset,
    maxY: 11 - inset,
  })
  assert.deepEqual(
    board.terrainStones.toSorted((a, b) => a.y - b.y || a.x - b.x),
    row.setup.terrainStones.filter(
      ({ x, y }) => Math.min(x, y, 11 - x, 11 - y) >= inset,
    ),
  )
  return [
    inset,
    row.setup.soldiers.map(({ id }, index) => {
      const {
        position: p,
        status,
        facing,
      } = board.soldiers.find((s) => s.id === id)
      if (!p) return -1
      const dir = directions.indexOf(facing)
      assert(dir >= 0)
      // STONE never turns. Keep its pose once per Soldier, outside the
      // packed frames used for historical opening comparisons.
      if (status === "STONE") stonePoses[index] = 4 + dir
      return (12 * p.y + p.x) * 5 + (status === "STONE" ? 4 : dir)
    }),
  ]
}
export function game(row, replay, markLanes = false) {
  const { bottom, top, slot, setup, key, match } = row
  const frames = []
  const stonePoses = []
  const switched = new Set()
  const { events } = replay.projection
  const { states } = replay
  assert.equal(states.length, events.length)
  // Store changed marker sets separately. Keep the board comparison format
  // intact and export only indices, counts and public display text.
  const track = advanceTrack(states, events)
  const reactions = {},
    sweeps = {},
    chances = {},
    beats = {}
  const indices = new Map(setup.soldiers.map((s, i) => [s.id, i]))
  for (const [i, frame] of track.entries()) {
    const n = events[i].sequence
    if (frame.marks !== track[i - 1]?.marks)
      chances[n] = Object.fromEntries(
        [...frame.marks].map(([id, mark]) => [indices.get(id), mark]),
      )
    if (frame.sweep)
      sweeps[n] = [frame.sweep.map((id) => indices.get(id)), frame.sweepRow]
    const note = chanceCaption(frame, label)
    if (note) beats[n] = [note, frame.warning ?? null]
  }
  const holds = Object.fromEntries(
    cinematicStops(states, events, track).map(({ index, ms }) => [
      events[index].sequence,
      ms,
    ]),
  )
  // Preserve the historical packed resolutions. For exact inspection, add
  // just a label and clock for intervening events. A change first made at
  // an omitted event (notably a Backstab) needs its own complete board.
  const extra = []
  for (const [i, event] of events.entries()) {
    if (holds[event.sequence]) {
      const reaction = reactionFor(
        states[i - 1]?.board,
        states[i].board,
        event,
        states[0].board.bounds,
      )
      if (reaction)
        reactions[event.sequence] = {
          kind: reaction.kind,
          sign: reaction.sign,
          actors: reaction.actors.map(({ role, id, direction }) => [
            role,
            indices.get(id),
            direction,
          ]),
        }
    }
    let text = description(event, row)
    const { sequence, context: c, type, payload: p } = event
    assert.equal(states[i].sequence ?? sequence, sequence)
    if (!text) {
      const title =
        type === "AWARENESS_GRID_OBSERVED"
          ? "Observation"
          : type.replaceAll("_", " ")
      const frame = [
        sequence,
        title,
        c.phaseNumber,
        c.roundNumber,
        c.cycleIndex,
      ]
      if (holds[sequence]) {
        if (type === "BACKSTAB_RESOLVED") {
          const victims = states[i].board.soldiers.filter(
            (s) =>
              s.status === "STONE" &&
              states[i - 1].board.soldiers.some(
                (t) => t.id === s.id && t.status === "ACTIVE",
              ),
          )
          frame[1] =
            "Backstab · " +
            victims.map((s) => label(s.id)).join(" + ") +
            " → STONE"
        }
        frame.push(...encode(states[i].board, row, stonePoses))
      }
      extra.push(frame)
      continue
    }
    const [inset, pieces] = encode(states[i].board, row, stonePoses)
    let lane
    if (markLanes && type === "MOVE_ADVANCED" && !switched.has(p.soldierId)) {
      const position = (n) =>
        states[n].board.soldiers.find((s) => s.id === p.soldierId).position
      const { x, y } = position(i - 1)
      const toX = position(i).x
      lane = laneChange(c.phaseNumber, x, y, toX)
      if (lane) {
        switched.add(p.soldierId)
        text = `${label(p.soldierId)} enters the ${lane} at (${toX},${y})`
      }
    }
    const highlight = [
      "PUSH_RESOLVED",
      "PUSH_BLOCKED",
      "MOVE_BLOCKED",
      "SOLDIER_STONED",
      "SOLDIER_FELL",
      "CONTRACTION_RESOLVED",
    ].includes(type)
    const hold =
      type === "TURN_RESOLVED" &&
      states[i - 1].board.soldiers.find((s) => s.id === p.soldierId).facing ===
        p.direction
    frames.push([
      sequence,
      hold
        ? label(p.soldierId) + " keeps facing " + p.direction.toLowerCase()
        : text,
      c.phaseNumber,
      c.roundNumber,
      c.cycleIndex,
      inset,
      pieces,
      setup.soldiers.findIndex((s) => s.id === p.soldierId),
      lane ? 2 : highlight ? 1 : hold ? -1 : 0,
    ])
  }
  return {
    key,
    stonePoses,
    reactions,
    sweeps,
    chances,
    beats,
    holds,
    extra,
    matchId: match.matchId,
    bottom,
    top,
    first:
      slot.bottomPlayerId === slot.initialInitiativePlayerId
        ? "Blue"
        : "Orange",
    frames,
  }
}
