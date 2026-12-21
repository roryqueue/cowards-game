import { replayView } from "../matches/perspective.js"
import type {
  ReplayFilters,
  ReplayHit,
  ChroniclePublicEvent,
} from "@cowards/spec"
import type { ReplayReadyDto } from "../matches/types.js"

// Count each resolved Action once. A successful Push has a separate Push
// event and a MOVE_ADVANCED. A pushed victim's fall isn't a failed MOVE.
function resolution(
  type: ChroniclePublicEvent["type"],
  reason: unknown,
  credit: unknown,
): Pick<ReplayHit, "action" | "outcome"> {
  switch (type) {
    case "MOVE_ADVANCED":
      return {
        action: "MOVE",
        outcome: credit === false ? "returned" : "advanced",
      }
    case "MOVE_BLOCKED":
    case "PUSH_BLOCKED":
      return { action: "MOVE", outcome: "blocked" }
    case "TURN_RESOLVED":
      return { action: "TURN", outcome: "turned" }
    case "SOLDIER_STONED":
      if (reason === "TURN_TO_STONE")
        return { action: "TURN_TO_STONE", outcome: "stoned" }
      break
    case "SOLDIER_FELL":
      if (reason === "MOVED_OFF_BOARD")
        return { action: "MOVE", outcome: "walked_off" }
  }
  return {}
}

export function queryReplay(data: ReplayReadyDto, filters: ReplayFilters) {
  const perspective = filters.perspective ?? "spectator"
  const { projection, metadata } = replayView(data, perspective)
  if (
    data.mode !== "public" ||
    projection.viewer.access !== "public" ||
    metadata.matchId !== filters.matchId
  )
    throw Error("Public replay unavailable.")
  const { offset, limit, matchId } = filters
  const events: ReplayHit[] = []
  let total = 0,
    previous: number | null = null
  for (const { type, sequence, context: c, payload } of projection.events) {
    if (!searchable(type)) continue
    const before: number | null = previous
    previous = sequence
    const p =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload
        : {}
    const soldier =
      typeof p.soldierId === "string"
        ? p.soldierId
        : type === "BACKSTAB_RESOLVED"
          ? undefined
          : c.soldierId
    const team = soldier?.startsWith("bottom-")
      ? "Blue"
      : soldier?.startsWith("top-")
        ? "Orange"
        : undefined
    const hit: ReplayHit = {
      sequence,
      before,
      eventType: type,
      team,
      soldier,
      phase: c.phaseNumber,
      round: c.roundNumber,
      activation:
        c.activationIndex === undefined ? undefined : c.activationIndex + 1,
      cycle: c.cycleIndex === undefined ? undefined : c.cycleIndex + 1,
      ...resolution(type, p.reason, p.advanceCredit),
      direction:
        p.direction === "UP" ||
        p.direction === "DOWN" ||
        p.direction === "LEFT" ||
        p.direction === "RIGHT"
          ? p.direction
          : undefined,
      reason: typeof p.reason === "string" ? p.reason : undefined,
    }
    if (
      (
        [
          "team",
          "soldier",
          "phase",
          "round",
          "activation",
          "cycle",
          "eventType",
          "action",
          "direction",
        ] as const
      ).some((k) => filters[k] !== undefined && filters[k] !== hit[k])
    )
      continue
    if (
      filters.outcome === "failed"
        ? hit.outcome !== "blocked" && hit.outcome !== "walked_off"
        : filters.outcome !== undefined && filters.outcome !== hit.outcome
    )
      continue
    if (total++ >= offset && events.length < limit) events.push(hit)
  }
  return {
    matchId,
    perspective,
    total,
    offset,
    nextOffset: offset + limit < total ? offset + limit : null,
    events,
  }
}

export function searchable(
  type: ChroniclePublicEvent["type"],
): type is ReplayHit["eventType"] {
  return ![
    "STRATEGY_EVALUATED",
    "ACTION_EMITTED",
    "AWARENESS_GRID_OBSERVED",
    "RUNTIME_VIOLATION",
    "PUSH_ATTEMPTED",
  ].includes(type)
}
