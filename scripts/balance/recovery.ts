import assert from "node:assert/strict"
import {
  movePosition,
  type GameState,
  type TransitionEventSummary,
} from "@cowards/engine"
import { DirectionSchema, type Position } from "@cowards/spec"

// Follow each displaced Soldier until its own Advance regains at least the
// pre-Push proximity to the center, it leaves ACTIVE play, or the Match ends.
export function recovery(
  start: GameState,
  events: readonly TransitionEventSummary[],
  owner: string,
) {
  const { minX, minY, maxX, maxY } = start.bounds
  const distance = (p: Position) =>
    Math.abs(p.x - (minX + maxX) / 2) + Math.abs(p.y - (minY + maxY) / 2)
  const positions = new Map<string, Position>()
  const ours = new Set<string>()
  for (const s of start.soldiers) {
    if (s.status !== "ACTIVE" || !s.position) continue
    positions.set(s.id, s.position)
    if (s.ownerPlayerId === owner) ours.add(s.id)
  }
  const pending = new Map<string, number>()
  let outward = 0,
    recovered = 0,
    lost = 0
  for (const { type, payload } of events) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      continue
    const { soldierId: id, targetSoldierId: target } = payload
    if (typeof id !== "string") continue
    if (type === "SOLDIER_STONED" || type === "SOLDIER_FELL") {
      positions.delete(id)
      if (pending.delete(id)) lost++
    } else if (type === "PUSH_RESOLVED" && !payload.pushedOffBoard) {
      // MOVE_ADVANCED will move the pusher. An off-board target receives
      // SOLDIER_FELL and has no opportunity to begin a recovery.
      assert(typeof target === "string")
      const from = positions.get(id),
        before = positions.get(target)
      assert(from && before)
      const after = { x: 2 * before.x - from.x, y: 2 * before.y - from.y }
      positions.set(target, after)
      if (
        ours.has(target) &&
        !ours.has(id) &&
        !pending.has(target) &&
        distance(after) > distance(before)
      ) {
        pending.set(target, distance(before))
        outward++
      }
    } else if (type === "MOVE_ADVANCED") {
      const before = positions.get(id)
      assert(before)
      const after = movePosition(
        before,
        DirectionSchema.parse(payload.direction),
      )
      positions.set(id, after)
      const threshold = pending.get(id)
      if (threshold !== undefined && distance(after) <= threshold) {
        pending.delete(id)
        recovered++
      }
    }
  }
  return { outward, recovered, lost, pending: pending.size }
}
