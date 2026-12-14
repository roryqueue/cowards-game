import type { ReplayReadyDto } from "../../types.js"
export type Side = "Blue" | "Orange"
export interface Moment {
  index: number
  side: Side | null
  soldierId?: string | undefined
  detail: string
}
const names = ["STONE", "Falls", "Pushes", "Backstabs", "Violations"] as const
export type Stat = (typeof names)[number]
export const stats = names

export function matchStory(
  data: Pick<ReplayReadyDto, "metadata" | "timeline" | "states" | "mode">,
) {
  const { timeline, states, metadata } = data
  const last = states.at(-1)
  if (
    data.mode !== "public" ||
    !last?.outcome ||
    last.outcome.type === "FAILED" ||
    !timeline.length ||
    timeline.length !== states.length
  )
    return null
  const side = (id: unknown): Side | null =>
    id === metadata.bottomPlayerId
      ? "Blue"
      : id === metadata.topPlayerId
        ? "Orange"
        : null
  const events: Record<Stat, Moment[]> = {
    STONE: [],
    Falls: [],
    Pushes: [],
    Backstabs: [],
    Violations: [],
  }
  const visible = new Set<number>()
  const highlights = new Set<number>()
  const active = { Blue: 0, Orange: 0 }
  for (const s of last.board.soldiers) {
    const team = side(s.ownerPlayerId)
    if (team && s.status === "ACTIVE") active[team]++
  }
  let advanced = false,
    contracted = false
  for (const [index, event] of timeline.entries()) {
    const current = states[index]!
    if (current.sequence !== event.sequence) return null
    const prev = states[index - 1]?.board
    if (!prev) continue
    const payload =
      event.payload &&
      typeof event.payload === "object" &&
      !Array.isArray(event.payload)
        ? event.payload
        : {}
    const unit = (id: unknown) => prev.soldiers.find((s) => s.id === id)
    const mark = (key: Stat, m: Moment) => {
      if (!events[key].length) highlights.add(index)
      events[key].push(m)
      visible.add(index)
    }
    if (event.type === "MOVE_ADVANCED" && !advanced) {
      highlights.add(index)
      advanced = true
    }
    if (event.type === "CONTRACTION_RESOLVED" && !contracted) {
      highlights.add(index)
      contracted = true
    }
    if (event.type === "PUSH_RESOLVED") {
      const actor = unit(payload.soldierId),
        target = unit(payload.targetSoldierId)
      mark("Pushes", {
        index,
        side: side(actor?.ownerPlayerId),
        soldierId: target?.id,
        detail: payload.pushedOffBoard ? "Pushed off board" : "Side Push",
      })
    }
    if (event.type === "RUNTIME_VIOLATION") {
      mark("Violations", {
        index,
        side: side(payload.playerId) ?? side(event.context.actingPlayerId),
        soldierId: event.context.soldierId,
        detail: "Runtime violation",
      })
    }
    // Count actual transitions, including STONE → FALLEN. A later confirmation
    // is not a second change. Mutual Backstabs have one victim per pair.
    for (const s of current.board.soldiers) {
      const before = unit(s.id)
      if (!before || before.status === s.status) continue
      const transition = {
        index,
        side: side(s.ownerPlayerId),
        soldierId: s.id,
        detail: before.status + " → " + s.status,
      }
      if (s.status === "FALLEN") mark("Falls", transition)
      if (s.status === "STONE") {
        mark("STONE", transition)
        if (event.type === "BACKSTAB_RESOLVED")
          mark("Backstabs", { ...transition, detail: "Caught from behind" })
      }
    }
    if (
      [
        "MOVE_ADVANCED",
        "TURN_RESOLVED",
        "MOVE_BLOCKED",
        "PUSH_BLOCKED",
        "CONTRACTION_RESOLVED",
        "MATCH_ENDED",
      ].includes(event.type)
    )
      visible.add(index)
  }
  const end = timeline.length - 1
  highlights.add(end)
  visible.add(end)
  return {
    active,
    events,
    end,
    visible,
    highlights: [...highlights].sort((a, b) => a - b),
    result:
      last.outcome.type === "DRAW"
        ? "Draw"
        : side(last.outcome.winnerPlayerId) + " wins",
    suggestion: events.Violations.length
      ? "Inspect the first runtime violation before changing tactics."
      : events.Backstabs.length
        ? "Check the square behind the victim. Could a different facing protect it?"
        : events.Pushes.length
          ? "Try approaching from a different side. Compare the first Push."
          : "No successful Push or Backstab. Try advancing toward an enemy and compare the route.",
  }
}

export type Story = NonNullable<ReturnType<typeof matchStory>>
