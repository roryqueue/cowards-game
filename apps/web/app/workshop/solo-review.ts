import {
  localRevisionModifiers,
  revisionVisibility,
  revisionOrders,
} from "@cowards/spec/local-settings"
import type { FullBoardSnapshot } from "@cowards/spec"
import type { ReplayReadyDto } from "../matches/types.js"
import { matchStory, stats } from "../matches/[matchId]/replay/match-story.js"
import { getOwnerAwarenessGridInspection } from "../matches/[matchId]/replay/replay-state.js"

// Render the public snapshot independently of the owner observation.
// A missing observation never falls back to the actual board.
export function boardCell(
  board: FullBoardSnapshot,
  soldier: string,
  x: number,
  y: number,
) {
  const { minX, maxX, minY, maxY } = board.bounds
  if (x < minX || x > maxX || y < minY || y > maxY) return { contents: "WALL" }
  if (board.terrainStones.some((p) => p.x === x && p.y === y))
    return { contents: "TERRAIN_STONE" }
  const piece = board.soldiers.find(
    (s) => s.position?.x === x && s.position.y === y,
  )
  if (!piece) return { contents: "EMPTY" }
  const side = board.soldiers.find((s) => s.id === soldier)?.ownerPlayerId
  return {
    contents:
      (piece.ownerPlayerId === side ? "FRIENDLY_" : "ENEMY_") + piece.status,
    facing: piece.facing ?? undefined,
  }
}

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
    const observation = owner.timeline[index - 1]
    const state = states[index - 1]
    if (!state || state.sequence !== entry.sequence - 1) return []
    const soldier = state.board.soldiers.find(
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
    const grid =
      observation?.type === "AWARENESS_GRID_OBSERVED" &&
      observation.context.actingPlayerId === metadata.bottomPlayerId &&
      observation.sequence === state.sequence &&
      observation.context.activationId === entry.context.activationId &&
      observation.context.cycleIndex === entry.context.cycleIndex &&
      observation.context.soldierId === soldier.id
        ? getOwnerAwarenessGridInspection(owner, observation)
        : null
    return [
      {
        sequence: entry.sequence,
        phase: entry.context.phaseNumber,
        round: entry.context.roundNumber,
        cycle: entry.context.cycleIndex,
        board: grid ? state.board : null,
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
    const prefix =
      "strategy-revision:" +
      localRevisionModifiers(
        revisionOrders(r.revision),
        revisionVisibility(r.revision),
      )
    const digest = r.opponentRevision.slice(prefix.length)
    return r.opponentRevision.startsWith(prefix) &&
      /^[0-9a-f]{64}$/.test(digest)
      ? digest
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
