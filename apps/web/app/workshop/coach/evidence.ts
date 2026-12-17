import { programFrame, replayView } from "../../matches/perspective.js"
import { opponentCode } from "../solo-compatibility.js"
import { soloInitiative } from "@cowards/spec"
import type { ReplayReadyDto } from "../../matches/types.js"
import { caption } from "../../matches/[matchId]/replay/exchanges.js"
import { matchStory } from "../../matches/[matchId]/replay/match-story.js"
import { revisionLabel } from "../local-draft.js"
import { soloSeat } from "../../../lib/solo-seats.js"
import { soloChoices } from "../solo-review.js"
import type { SoloRun } from "../types.js"

// Accept only a public projection of the exact completed solo run. Neither a
// client-supplied caption nor an owner observation is evidence for a brief.
export function evidence(data: ReplayReadyDto, run: SoloRun) {
  const frame = programFrame(data, "player:workshop-local")
  data = replayView(data, frame.perspective)
  const story = matchStory(data)
  const { metadata: m, timeline } = data
  const { strategyRevisionIds, seed } = data.projection.reproducibility
  const { side, opponent, team, localIndex, opponentIndex } = soloSeat(m)
  const revision = strategyRevisionIds[localIndex]
  const opponentRevision = strategyRevisionIds[opponentIndex]
  const match = run.summary.matches[0]
  if (
    !story ||
    data.mode !== "public" ||
    !match?.hasReplay ||
    run.summary.status !== "complete" ||
    m.matchId !== match.matchId ||
    m.bottomPlayerId !== match.bottomPlayerId ||
    m.topPlayerId !== match.topPlayerId ||
    m.arenaVariantId !==
      (run.arena === "Smoke" ? "arena:smoke:v1" : "arena:standard-cross:v1") ||
    (run.summary.seed !== undefined && seed !== run.summary.seed) ||
    revision !== run.revisionId ||
    !opponentRevision ||
    !opponentCode(revision, opponentRevision, opponent) ||
    opponentRevision !== run.summary.opponentRevisionId
  )
    return null
  const opening = {
    ...frame,
    id: m.matchId,
    revision,
    opponentRevision,
    opponent,
    arena: run.arena,
    side,
    seed,
    initialInitiative: soloInitiative(side, seed),
  }
  const moments = timeline.flatMap((entry, i) =>
    story.visible.has(i) && entry.privacy === "public"
      ? [{ sequence: entry.sequence, fact: caption(data, i), kind: entry.type }]
      : [],
  )
  const actions = soloChoices(data).map(
    ({ sequence, soldier, action, position }) => ({
      sequence,
      soldier,
      action,
      position,
    }),
  )
  const own = (events: { index: number; side: string | null }[]) =>
    events
      .filter((e) => e.side === team)
      .map((e) => timeline[e.index]!.sequence)
  const totals = {
    [team + " caught from behind"]: own(story.events.Backstabs),
    [team + " lost to contraction"]: own(
      story.events.Falls.filter(
        (e) =>
          timeline[e.index]?.type === "CONTRACTION_RESOLVED" &&
          data.states[e.index - 1]?.board.soldiers.some(
            (s) => s.id === e.soldierId && s.status === "ACTIVE",
          ),
      ),
    ),
    [team + " falls"]: own(story.events.Falls),
    [team + " Pushes"]: own(story.events.Pushes),
    [team + " turns to STONE"]: own(story.events.STONE),
    [team + " holds or turns"]: actions
      .filter((e) => e.action.startsWith("TURN "))
      .map((e) => e.sequence),
  }
  const measures = Object.entries(totals).map(([name, list]) => ({
    name,
    count: list.length,
    sequences: list,
  }))
  return {
    opening,
    moments,
    actions,
    measures,
    result: story.result,
    active: story.active,
  }
}
export type Evidence = NonNullable<ReturnType<typeof evidence>>
// Older saved coaching notes recorded the local player ID for bottom-only practice.
function recordedSide(side: string) {
  return side === "player:workshop-local" ? "bottom" : side
}
export function matched(a: Evidence["opening"], b: Evidence["opening"]) {
  return (
    a.revision !== b.revision &&
    revisionLabel(a.revision) === revisionLabel(b.revision) &&
    a.opponentRevision === b.opponentRevision &&
    a.opponent === b.opponent &&
    recordedSide(a.side) === recordedSide(b.side) &&
    (a.initialInitiative ?? "first") === (b.initialInitiative ?? "first") &&
    a.seed === b.seed &&
    a.arena === b.arena
  )
}
