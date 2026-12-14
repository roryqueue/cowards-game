import type { ReplayReadyDto } from "../../matches/types.js"
import { caption } from "../../matches/[matchId]/replay/exchanges.js"
import { matchStory } from "../../matches/[matchId]/replay/match-story.js"
import { revisionLabel } from "../local-draft.js"
import { blueChoices } from "../solo-review.js"
import type { SoloRun } from "../types.js"

// Accept only a public projection of the exact completed solo run. Neither a
// client-supplied caption nor an owner observation is evidence for a brief.
export function evidence(data: ReplayReadyDto, run: SoloRun) {
  const story = matchStory(data)
  const { metadata: m, timeline } = data
  const {
    strategyRevisionIds: [revision, opponentRevision],
    seed,
  } = data.projection.reproducibility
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
    revision !== run.revisionId ||
    !opponentRevision ||
    opponentRevision !== run.summary.opponentRevisionId
  )
    return null
  const opening = {
    id: m.matchId,
    revision,
    opponentRevision,
    opponent: m.topPlayerId,
    arena: run.arena,
    side: m.bottomPlayerId,
    seed,
  }
  const moments = timeline.flatMap((entry, i) =>
    story.visible.has(i) && entry.privacy === "public"
      ? [{ sequence: entry.sequence, fact: caption(data, i), kind: entry.type }]
      : [],
  )
  const actions = blueChoices(data).map(
    ({ sequence, soldier, action, position }) => ({
      sequence,
      soldier,
      action,
      position,
    }),
  )
  const blue = (events: { index: number; side: string | null }[]) =>
    events
      .filter((e) => e.side === "Blue")
      .map((e) => timeline[e.index]!.sequence)
  const totals = {
    "Blue caught from behind": blue(story.events.Backstabs),
    "Blue lost to contraction": blue(
      story.events.Falls.filter(
        (e) =>
          timeline[e.index]?.type === "CONTRACTION_RESOLVED" &&
          data.states[e.index - 1]?.board.soldiers.some(
            (s) => s.id === e.soldierId && s.status === "ACTIVE",
          ),
      ),
    ),
    "Blue falls": blue(story.events.Falls),
    "Blue Pushes": blue(story.events.Pushes),
    "Blue turns to STONE": blue(story.events.STONE),
    "Blue holds or turns": actions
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
export function matched(a: Evidence["opening"], b: Evidence["opening"]) {
  return (
    a.revision !== b.revision &&
    revisionLabel(a.revision) === revisionLabel(b.revision) &&
    a.opponentRevision === b.opponentRevision &&
    a.opponent === b.opponent &&
    a.side === b.side &&
    a.seed === b.seed &&
    a.arena === b.arena
  )
}
