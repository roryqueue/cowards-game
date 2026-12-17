import {
  revisionCallbacks,
  revisionCoordinates,
} from "@cowards/spec/local-settings"
import { programFrame, replayView } from "../matches/perspective.js"
import { soloSeat, LOCAL_WORKSHOP_PLAYER_ID } from "../../lib/solo-seats.js"
import { opponentCode } from "./solo-compatibility.js"
import { soloInitiative, type FullBoardSnapshot } from "@cowards/spec"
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
  const { metadata, timeline } = data
  if (
    !story ||
    owner.mode !== "owner" ||
    owner.metadata.hash !== metadata.hash ||
    owner.ownerPlayerId !== LOCAL_WORKSHOP_PLAYER_ID
  )
    return null
  const { strategyRevisionIds, seed } = data.projection.reproducibility
  if (strategyRevisionIds.length !== 2) return null
  const { side, opponent, team, opponentIndex, localIndex } = soloSeat(metadata)
  const frame = programFrame(data, LOCAL_WORKSHOP_PLAYER_ID)
  const actions = soloChoices(
    replayView(data, frame.perspective),
    replayView(owner, frame.perspective),
  )
  const first = story.events.Backstabs[0]
  // A single Cycle check can catch Soldiers on both teams.
  const caught = new Set(
    story.events.Backstabs.filter((m) => m.index === first?.index).map(
      (m) => m.side,
    ),
  )
  return {
    ...frame,
    firstBackstab: first
      ? {
          sequence: timeline[first.index]!.sequence,
          victim: caught.size > 1 ? "Both teams" : first.side,
        }
      : null,
    id: metadata.matchId,
    arena: metadata.arenaVariantId,
    opponent,
    opponentRevision: strategyRevisionIds[opponentIndex]!,
    revision: strategyRevisionIds[localIndex]!,
    side,
    team,
    seed,
    initialInitiative: soloInitiative(side, seed),
    actions,
    result: story.result,
    active: story.active[team],
    facts: stats.map((name) => ({
      name,
      count: story.events[name].length,
      sequence: timeline[story.events[name][0]?.index ?? -1]?.sequence,
    })),
  }
}
export type SoloReview = NonNullable<ReturnType<typeof summarizeSolo>>
function sameOpponent(a: SoloReview, b: SoloReview) {
  if (a.opponent !== b.opponent) return false
  const code = opponentCode(a.revision, a.opponentRevision, a.opponent)
  return (
    !!code && code === opponentCode(b.revision, b.opponentRevision, b.opponent)
  )
}
export function samePosition(a: SoloReview, b: SoloReview) {
  return (
    a.revision !== b.revision &&
    revisionCallbacks(a.revision) === revisionCallbacks(b.revision) &&
    revisionCoordinates(a.revision) === revisionCoordinates(b.revision) &&
    a.arena === b.arena &&
    sameOpponent(a, b) &&
    a.side === b.side &&
    a.initialInitiative === b.initialInitiative &&
    a.seed === b.seed
  )
}
export function firstDifference(a: SoloReview, b: SoloReview) {
  if (!samePosition(a, b)) return -1
  return differentChoice(a.actions, b.actions)
}
type RecordedChoice = Pick<SoloReview["actions"][number], "soldier" | "action">
export function differentChoice(a: RecordedChoice[], b: RecordedChoice[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i],
      right = b[i]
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

export function soloChoices(
  { timeline, states }: ReplayReadyDto,
  owner?: ReplayReadyDto,
) {
  return timeline.flatMap((entry, index) => {
    if (
      entry.type !== "ACTION_EMITTED" ||
      entry.context.actingPlayerId !== LOCAL_WORKSHOP_PLAYER_ID
    )
      return []
    const observation = owner?.timeline[index - 1]
    const state = states[index - 1]
    if (!state || state.sequence !== entry.sequence - 1) return []
    const soldier = state.board.soldiers.find(
      (s) =>
        s.id === entry.context.soldierId &&
        s.ownerPlayerId === LOCAL_WORKSHOP_PLAYER_ID,
    )
    if (!soldier?.position) return []
    const payload = entry.payload
    const action =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload.action
        : null
    if (!action || typeof action !== "object" || Array.isArray(action))
      return []
    const section = owner?.projection.ownerPrivate
    const rows =
      section?.playerId === LOCAL_WORKSHOP_PLAYER_ID ? section.data : null
    const row =
      rows && typeof rows === "object" && !Array.isArray(rows)
        ? rows["private:event:" + entry.sequence]
        : null
    const waited =
      row &&
      typeof row === "object" &&
      !Array.isArray(row) &&
      row.ownerPlayerId === LOCAL_WORKSHOP_PLAYER_ID &&
      row.soldierId === soldier.id &&
      row.waited === true
    const grid =
      owner &&
      observation?.type === "AWARENESS_GRID_OBSERVED" &&
      observation.context.actingPlayerId === LOCAL_WORKSHOP_PLAYER_ID &&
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
        action: waited
          ? "WAIT"
          : [action.type, action.direction].filter(Boolean).join(" "),
        cells: grid?.cells ?? null,
      },
    ]
  })
}
