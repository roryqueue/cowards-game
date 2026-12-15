// Allowlist display data from the public replay only. Store one compact board
// per visible event so seeking is independent of the previous playhead.
import assert from "node:assert/strict"
import { laneChange } from "./lanes.mjs"
const label = (id) =>
  id.replace("bottom-soldier-", "Blue ").replace("top-soldier-", "Orange ")
function description({ type, payload: p }, row) {
  const who = p.soldierId ? label(p.soldierId) : ""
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
      return who + " advances " + p.direction.toLowerCase()
    case "TURN_RESOLVED":
      return who + " turns " + (p.direction ?? p.facing ?? "").toLowerCase()
    case "SOLDIER_STONED":
      return who + " → STONE · " + p.reason.replaceAll("_", " ")
    case "SOLDIER_FELL":
      return who + " falls · " + p.reason.replaceAll("_", " ")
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
  for (const event of replay.projection.events) {
    let text = description(event, row)
    if (!text) continue
    const { sequence, context: c, type, payload: p } = event
    const [inset, pieces] = encode(
      replay.states[sequence].board,
      row,
      stonePoses,
    )
    let lane
    if (markLanes && type === "MOVE_ADVANCED" && !switched.has(p.soldierId)) {
      const position = (n) =>
        replay.states[n].board.soldiers.find((s) => s.id === p.soldierId)
          .position
      const { x, y } = position(sequence - 1)
      const toX = position(sequence).x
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
      replay.states[sequence - 1].board.soldiers.find(
        (s) => s.id === p.soldierId,
      ).facing === p.direction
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
