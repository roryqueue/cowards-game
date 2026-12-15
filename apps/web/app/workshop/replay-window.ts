import type { ReplayReadyDto } from "../matches/types.js"
import { caption } from "../matches/[matchId]/replay/exchanges.js"
import { matchStory, stats } from "../matches/[matchId]/replay/match-story.js"

// Reuse the spectator projection. Never copy raw event payloads or owner views.
export function replayWindow(data: ReplayReadyDto, sequence: number) {
  const story = matchStory(data)
  if (!story) return null
  const { timeline, states, metadata } = data
  const index = timeline.findIndex((e) => e.sequence === sequence)
  if (index < 0 || timeline[index]?.privacy !== "public") return null
  const events = []
  let nextSequence = null
  for (let i = index; i < timeline.length; i++) {
    const event = timeline[i]!
    if (
      event.privacy !== "public" ||
      (i !== index && !story.visible.has(i) && event.type !== "ACTION_EMITTED")
    )
      continue
    if (events.length === 24) {
      nextSequence = event.sequence
      break
    }
    const p = event.payload
    const action =
      event.type === "ACTION_EMITTED" &&
      p &&
      typeof p === "object" &&
      !Array.isArray(p)
        ? p.action
        : null
    events.push({
      sequence: event.sequence,
      type: event.type,
      phase: event.context.phaseNumber,
      round: event.round,
      cycle: event.cycle,
      soldier: event.context.soldierId,
      fact:
        action && typeof action === "object" && !Array.isArray(action)
          ? [action.type, action.direction].filter(Boolean).join(" ")
          : caption(data, i),
    })
  }
  return {
    matchId: metadata.matchId,
    arena: metadata.arenaVariantId,
    blue: metadata.bottomPlayerId,
    orange: metadata.topPlayerId,
    result: story.result,
    finalActive: story.active,
    stats: stats.map((name) => ({
      name,
      count: story.events[name].length,
      firstSequence: timeline[story.events[name][0]?.index ?? -1]?.sequence,
    })),
    sequence,
    before: states[index - 1]?.board ?? null,
    after: states[index]!.board,
    events,
    nextSequence,
  }
}
