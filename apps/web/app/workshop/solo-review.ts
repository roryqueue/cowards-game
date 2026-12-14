import type { ReplayReadyDto } from "../matches/types.js"
import { matchStory, stats } from "../matches/[matchId]/replay/match-story.js"
import { getOwnerAwarenessGridInspection } from "../matches/[matchId]/replay/replay-state.js"

export function summarizeSolo(data: ReplayReadyDto, owner: ReplayReadyDto) {
  const story = matchStory(data)
  const { metadata, timeline, states } = data
  if (
    !story ||
    owner.mode !== "owner" ||
    owner.metadata.hash !== metadata.hash ||
    owner.ownerPlayerId !== metadata.bottomPlayerId
  )
    return null
  const { strategyRevisionIds, seed } = data.projection.reproducibility
  if (strategyRevisionIds.length !== 2) return null
  const actions = timeline.flatMap((entry, index) => {
    if (
      entry.type !== "ACTION_EMITTED" ||
      entry.context.actingPlayerId !== metadata.bottomPlayerId
    )
      return []
    const soldier = states[index]?.board.soldiers.find(
      (s) =>
        s.id === entry.context.soldierId &&
        s.ownerPlayerId === metadata.bottomPlayerId,
    )
    if (!soldier?.position) return []
    const payload = entry.payload
    const action =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload.action
        : null
    if (!action || typeof action !== "object" || Array.isArray(action))
      return []
    const observation = owner.timeline[index - 1]
    const grid =
      observation?.type === "AWARENESS_GRID_OBSERVED" &&
      observation.context.actingPlayerId === metadata.bottomPlayerId &&
      observation.context.soldierId === soldier.id
        ? getOwnerAwarenessGridInspection(owner, observation)
        : null
    return [
      {
        sequence: entry.sequence,
        soldier: soldier.id,
        position: soldier.position,
        facing: soldier.facing,
        action: [action.type, action.direction].filter(Boolean).join(" "),
        cells: grid?.cells ?? null,
      },
    ]
  })
  const first = story.events.Backstabs[0]
  // A single Cycle check can catch Soldiers on both teams.
  const caught = new Set(
    story.events.Backstabs.filter((m) => m.index === first?.index).map(
      (m) => m.side,
    ),
  )
  return {
    firstBackstab: first
      ? {
          sequence: timeline[first.index]!.sequence,
          victim: caught.size > 1 ? "Both teams" : first.side,
        }
      : null,
    id: metadata.matchId,
    arena: metadata.arenaVariantId,
    opponent: metadata.topPlayerId,
    opponentRevision: strategyRevisionIds[1]!,
    revision: strategyRevisionIds[0]!,
    side: metadata.bottomPlayerId,
    seed,
    actions,
    result: story.result,
    active: story.active.Blue,
    facts: stats.map((name) => ({
      name,
      count: story.events[name].length,
      sequence: timeline[story.events[name][0]?.index ?? -1]?.sequence,
    })),
  }
}
export type SoloReview = NonNullable<ReturnType<typeof summarizeSolo>>
// Cautious and Reckless omit objectives. Their new IDs retain the exact
// original revision digest so only those clones can cross formats in review.
function sameOpponent(a: SoloReview, b: SoloReview) {
  if (!a.opponentRevision || a.opponent !== b.opponent) return false
  if (a.opponentRevision === b.opponentRevision) return true
  if (
    !["player:opponent:cautious", "player:opponent:reckless"].includes(
      a.opponent,
    )
  )
    return false
  const base = (r: SoloReview) => {
    const match = /^strategy-revision:(structured-v1:)?([0-9a-f]{64})$/.exec(
      r.opponentRevision,
    )
    return match && Boolean(match[1]) === r.revision.includes(":structured-v1:")
      ? match[2]
      : null
  }
  return !!base(a) && base(a) === base(b)
}
export function samePosition(a: SoloReview, b: SoloReview) {
  return (
    a.revision !== b.revision &&
    a.arena === b.arena &&
    sameOpponent(a, b) &&
    a.side === b.side &&
    a.seed === b.seed
  )
}
export function firstDifference(a: SoloReview, b: SoloReview) {
  if (!samePosition(a, b)) return -1
  for (let i = 0; i < Math.max(a.actions.length, b.actions.length); i++) {
    const left = a.actions[i],
      right = b.actions[i]
    if (
      !left ||
      !right ||
      left.soldier !== right.soldier ||
      left.action !== right.action
    )
      return i
  }
  return -1
}
