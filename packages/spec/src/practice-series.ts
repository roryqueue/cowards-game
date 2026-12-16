import type { PlayerSide } from "./types.js"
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

export const PRACTICE_REMATCH_SIZE = CANONICAL_SET_CONDITION_ROWS_V1_37.length
export const PRACTICE_SERIES_SIZE = opponents.length * PRACTICE_REMATCH_SIZE
export const practiceOpponents = opponents.map(([slug, label]) => ({
  slug,
  label,
}))

export function practiceRematchOffset(slug: string): number | null {
  const index = opponents.findIndex(([key]) => key === slug)
  return index < 0 ? null : index * PRACTICE_REMATCH_SIZE
}

export function practiceSeriesScope(id: string) {
  const match =
    /^match-set:workshop:practice:(?:series-v1|rematch-v1:([a-z-]+)):[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.exec(
      id,
    )
  if (!match) return null
  const slug = match[1]
  if (!slug) return { offset: 0, size: PRACTICE_SERIES_SIZE }
  const offset = practiceRematchOffset(slug)
  if (offset === null) return null
  return { offset, size: PRACTICE_REMATCH_SIZE, rematchOpponent: slug }
}

export const isPracticeSeriesId = (id: string) =>
  practiceSeriesScope(id) !== null

// Resolve a run-local suffix to the original frozen schedule position.
export function parsePracticeSeriesMatchId(id: string): number | null {
  const split = id.lastIndexOf(":")
  const index = id.slice(split + 1)
  if (!id.startsWith("match:") || !/^(0|[1-9][0-9]?)$/.test(index)) return null
  const scope = practiceSeriesScope(id.slice(6, split))
  if (!scope || Number(index) >= scope.size) return null
  return scope.offset + Number(index)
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

export type SoloInitiative = "first" | "second"
export function soloPracticeCondition(
  startingSide: PlayerSide,
  initialInitiative: SoloInitiative = "first",
) {
  if (startingSide !== "bottom" && startingSide !== "top")
    throw new RangeError("Invalid practice starting side")
  if (initialInitiative !== "first" && initialInitiative !== "second")
    throw new RangeError("Invalid initial initiative")
  const { ordinal, seed } = practiceSeriesSlot(
    (startingSide === "top" ? 2 : 0) + (initialInitiative === "second" ? 1 : 0),
  )
  return { ordinal, seed }
}

// Stored solo Matches have one slot. Recover the canonical row from its
// validated seats and one of the two legacy replay seeds.
export function soloInitiative(
  side: PlayerSide,
  seed: unknown,
): SoloInitiative {
  for (const initiative of ["first", "second"] as const)
    if (soloPracticeCondition(side, initiative).seed === seed) return initiative
  throw new RangeError("Unknown solo practice seed")
}

// Unranked head-to-head sets use the same four positions and replay seeds.
// Opaque seats avoid publishing account IDs through the Chronicle.
export function duelSlot(ordinal: number) {
  const condition = CANONICAL_SET_CONDITION_ROWS_V1_37[ordinal]
  if (!condition) throw new RangeError("Invalid exhibition condition")
  const players = { a: "player:duel:a", b: "player:duel:b" } as const
  return {
    ordinal: condition.ordinal,
    seed: practiceSeriesSlot(ordinal).seed,
    bottomPlayerId: players[condition.bottom],
    topPlayerId: players[condition.top],
    initialInitiativePlayerId: players[condition.initialInitiative],
  }
}

export function parseDuelMatchId(id: string) {
  const match =
    /^match:match-set:workshop:practice:duel-v1:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:([0-3])$/.exec(
      id,
    )
  return match ? duelSlot(Number(match[1])) : null
}

export const isDuelMatchId = (id: string) => parseDuelMatchId(id) !== null
