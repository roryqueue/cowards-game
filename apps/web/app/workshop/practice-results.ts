import {
  revisionCallbacks,
  revisionCoordinates,
} from "@cowards/spec/local-settings"
import type { PracticeSeries, SeriesRef } from "./types.js"
import { LOCAL_WORKSHOP_PLAYER_ID } from "./workshop-client-state.js"

export function practiceResult(match: PracticeSeries["matches"][number]) {
  if (match.status === "failed_system") return "Error"
  if (match.status !== "complete")
    return match.status === "running" ? "Running" : "Queued"
  if (match.outcome?.type === "DRAW") return "Draw"
  if (match.outcome?.type !== "WIN") return "Error"
  return match.outcome.winnerPlayerId === LOCAL_WORKSHOP_PLAYER_ID
    ? "Win"
    : "Loss"
}

export function seriesStats(series: Pick<PracticeSeries, "matches">) {
  const results = series.matches.map(practiceResult)
  const count = (label: ReturnType<typeof practiceResult>) =>
    results.filter((result) => result === label).length
  const wins = count("Win"),
    losses = count("Loss"),
    draws = count("Draw"),
    errors = count("Error")
  const decided = wins + losses + draws
  return {
    wins,
    losses,
    draws,
    errors,
    decided,
    finished: decided + errors,
    results,
  }
}

export function canCompareRuns(current: SeriesRef, previous: SeriesRef) {
  return (
    revisionCallbacks(current.revisionId) ===
      revisionCallbacks(previous.revisionId) &&
    revisionCoordinates(current.revisionId) ===
      revisionCoordinates(previous.revisionId) &&
    current.matchSetId !== previous.matchSetId &&
    current.arenaVariantId === previous.arenaVariantId &&
    (!previous.rematchOpponent ||
      current.rematchOpponent === previous.rematchOpponent)
  )
}

export function practiceEvents(conditions: PracticeSeries["conditions"]) {
  const total = {
    chosenStone: 0,
    backstabs: 0,
    falls: 0,
    noAdvance: 0,
    violations: 0,
  }
  for (const { review } of conditions) {
    if (!review) return null
    total.chosenStone += review.chosenStone
    total.backstabs += review.backstabs
    total.falls += review.falls
    total.noAdvance += review.noAdvance
    total.violations += review.violations
  }
  return total
}

export function comparePracticeSeries(
  current: PracticeSeries,
  previous: PracticeSeries,
) {
  if (
    revisionCallbacks(current.revisionId) !==
      revisionCallbacks(previous.revisionId) ||
    revisionCoordinates(current.revisionId) !==
      revisionCoordinates(previous.revisionId) ||
    current.arenaVariantId !== previous.arenaVariantId ||
    current.status !== "complete" ||
    previous.status !== "complete" ||
    seriesStats(previous).decided !== previous.matchCount ||
    current.conditions.length !== current.matchCount ||
    previous.conditions.length !== previous.matchCount ||
    (previous.rematchOpponent &&
      previous.rematchOpponent !== current.rematchOpponent)
  )
    return null
  // Keep the original replay IDs when taking four positions from a full run.
  const indices = previous.conditions.flatMap(({ opponent }, index) =>
    !current.rematchOpponent || current.conditions[0]?.opponent === opponent
      ? [index]
      : [],
  )
  const conditions = indices.map((i) => previous.conditions[i]!)
  const matches = indices.map((i) => previous.matches[i]!)
  if (
    current.conditions.length !== conditions.length ||
    current.conditions.some((condition, index) => {
      const other = conditions[index]
      return (
        !other ||
        condition.opponent !== other.opponent ||
        condition.opponentRevisionId !== other.opponentRevisionId ||
        condition.side !== other.side ||
        condition.first !== other.first
      )
    })
  )
    return null
  const before = seriesStats({ matches })
  const after = seriesStats(current)
  if (
    before.decided !== current.matchCount ||
    after.decided !== current.matchCount
  )
    return null
  const value = { Win: 2, Draw: 1, Loss: 0 } as Record<string, number>
  const changes = after.results.map((result, index) =>
    Math.sign(value[result]! - value[before.results[index]!]!),
  )
  return {
    before,
    matches,
    events: practiceEvents(conditions),
    winDelta: after.wins - before.wins,
    improved: changes.filter((diff) => diff > 0).length,
    worse: changes.filter((diff) => diff < 0).length,
    changes,
  }
}

// Surface a repeated problem before an isolated one. Break ties with the
// schedule, never the order in which the jobs happened to finish.
export function seriesReviewTarget(series: PracticeSeries, changes?: number[]) {
  const setbacks = changes?.some((change) => change < 0) ?? false
  const groups = new Map<string, number[]>()
  series.matches.forEach((match, index) => {
    if (setbacks ? changes![index]! >= 0 : practiceResult(match) !== "Loss")
      return
    const opponent = series.conditions[index]!.opponent
    const group = groups.get(opponent) ?? []
    group.push(index)
    groups.set(opponent, group)
  })
  const positions = [...groups.values()].sort((a, b) => b.length - a.length)[0]
  if (!positions) return null
  const first =
    positions.find(
      (index) => series.conditions[index]!.review?.firstSequence,
    ) ?? positions[0]!
  return { index: first, count: positions.length, setbacks }
}
