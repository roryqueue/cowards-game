import { CANONICAL_SET_CONDITION_ROWS_V1_37 } from "./set-condition-policy-v1-37.js"

// Frozen local exercise. A change to opponents, geometry or order needs a new
// version so existing results can never be paired with different conditions.
const opponents = [
  ["cautious", "Cautious"],
  ["reckless", "Reckless"],
  ["centerline-bully", "Centerline Bully"],
  ["corner-lurker", "Corner Lurker"],
  ["backstab-hunter", "Backstab Hunter"],
] as const

export const PRACTICE_SERIES_SIZE =
  opponents.length * CANONICAL_SET_CONDITION_ROWS_V1_37.length

export const isPracticeSeriesId = (id: string) =>
  /^match-set:workshop:practice:series-v1:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(
    id,
  )

export function parsePracticeSeriesMatchId(id: string): number | null {
  const split = id.lastIndexOf(":")
  const index = id.slice(split + 1)
  if (
    !id.startsWith("match:") ||
    !isPracticeSeriesId(id.slice(6, split)) ||
    !/^(0|[1-9][0-9]?)$/.test(index) ||
    Number(index) >= PRACTICE_SERIES_SIZE
  )
    return null
  return Number(index)
}

export function practiceSeriesSlot(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= PRACTICE_SERIES_SIZE)
    throw new RangeError("Invalid practice series slot")
  const conditions = CANONICAL_SET_CONDITION_ROWS_V1_37
  const [slug, label] = opponents[Math.floor(index / conditions.length)]!
  const row = conditions[index % conditions.length]!
  const players = { a: "player:workshop-local", b: `player:opponent:${slug}` }
  // Keep the seed-based public reader aligned with explicit initial initiative.
  const seed =
    row.bottom === row.initialInitiative
      ? "seed:smoke:001:practice"
      : "seed:smoke:001:practice1"
  return {
    index,
    slug,
    label,
    seed,
    ordinal: row.ordinal,
    bottomPlayerId: players[row.bottom],
    topPlayerId: players[row.top],
    initialInitiativePlayerId: players[row.initialInitiative],
  }
}
