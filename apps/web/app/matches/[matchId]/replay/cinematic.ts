import type { FullBoardSnapshot } from "@cowards/spec"
import type { ReplayStateDto } from "../../types.js"
import type { ChanceFrame } from "./last-chance.js"

type Change = "board" | "loss" | "move" | "turn"

// Compare only what survives on the board between two settled frames.
// Array order and changes to a fallen Soldier have no visual meaning.
export function boardChange(
  before: FullBoardSnapshot,
  after: FullBoardSnapshot,
): Change | null {
  if (before === after) return null
  const a = before.bounds,
    b = after.bounds
  if (
    a.minX !== b.minX ||
    a.minY !== b.minY ||
    a.maxX !== b.maxX ||
    a.maxY !== b.maxY ||
    before.terrainStones.length !== after.terrainStones.length ||
    before.terrainStones.some(
      ({ x, y }) => !after.terrainStones.some((p) => p.x === x && p.y === y),
    )
  )
    return "board"

  const visible = new Map(
    before.soldiers.filter((s) => s.position).map((s) => [s.id, s]),
  )
  let change: Change | null = null
  for (const s of after.soldiers) {
    if (!s.position) continue
    const old = visible.get(s.id)
    if (
      !old?.position ||
      old.status !== s.status ||
      old.ownerPlayerId !== s.ownerPlayerId
    )
      return "loss"
    visible.delete(s.id)
    if (old.position.x !== s.position.x || old.position.y !== s.position.y)
      change = "move"
    else if (old.facing !== s.facing) change ??= "turn"
  }
  return visible.size ? "loss" : change
}

export interface Stop {
  index: number
  sequence: number
  ms: number
}

// Holds at 1×, including the time to animate INTO this position. The event
// can extend a stop. Only a recorded group warning can add a quiet beat.
export function cinematicStops(
  states: readonly ReplayStateDto[],
  events: readonly { type: string }[],
  track?: readonly ChanceFrame[],
): Stop[] {
  const stops: Stop[] = []
  for (const [index, { board, sequence }] of states.entries()) {
    const previous = states[index - 1]
    const change = previous && boardChange(previous.board, board)
    const bookend = !previous || index === states.length - 1
    const chance = track?.[index]
    if (!bookend && !change && !chance?.warning) continue
    const prior = stops.at(-1)
    const last = prior && track?.[prior.index]
    // A visible countdown already introduced the danger. Skip the
    // intermediate portrait if those same Soldiers just showed concern.
    if (
      !change &&
      !bookend &&
      chance?.warning === 3 &&
      last &&
      [...chance.marks].every(
        ([id, mark]) => mark !== 3 || Number(last.marks.get(id)) <= 5,
      )
    )
      continue
    const repeated = chance?.expired && last?.expired
    const ms = chance?.sweep
      ? 2500
      : bookend
        ? 2800
        : change === "board"
          ? 2400
          : change === "loss"
            ? repeated
              ? 1340
              : 1900
            : events[index]?.type === "PUSH_RESOLVED"
              ? 1100
              : change === "turn"
                ? 280
                : 380
    // Hold the setup before the consequence, including an Advance between
    // a Push and a Backstab. Never merge adjacent changes.
    if (
      prior &&
      (change === "loss" ||
        change === "board" ||
        events[prior.index]?.type === "PUSH_RESOLVED")
    )
      prior.ms = Math.max(prior.ms, 760)
    const hold =
      chance?.warning === 1
        ? 1380
        : chance?.warning === 3
          ? 660
          : chance?.escape
            ? 1200
            : 0
    stops.push({ index, sequence, ms: Math.max(ms, hold) })
  }
  return stops
}
