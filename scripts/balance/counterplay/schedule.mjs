import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  duelSlot,
  localRevisionModifiers,
} from "@cowards/spec"

export const dir = ".strategy-lab/v4/counterplay"
export const digest = (data) => createHash("sha256").update(data).digest("hex")
export const modes = Object.fromEntries(
  ["json-v1", "structured-v1"].flatMap((orders, i) =>
    ["clear-v1", "stone-cover-v1", "full-cover-v1"].map((visibility, j) => [
      "ABCDEF"[3 * i + j],
      { orders, visibility },
    ]),
  ),
)
const pairs = [
  "scout-local",
  "pincer-haven",
  "scout-pincer",
  "local-haven",
  "scout-haven",
  "local-pincer",
]
export function schedule(matchups = pairs, arms = Object.keys(modes)) {
  const rows = []
  for (const pair of matchups)
    for (const arena of ["smoke", "standard-cross"])
      for (let i = 0; i < 4; i++)
        for (const arm of arms) {
          const [a, b] = pair.split("-")
          const { id, name, initialBounds, terrainStones } =
            CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
              (x) =>
                x.schedulable &&
                x.status === "active" &&
                x.id === "arena:" + arena + ":v1",
            )
          const slot = duelSlot(i)
          const bottom = slot.bottomPlayerId.endsWith(":a") ? a : b
          const top = bottom === a ? b : a
          const group = [pair, arena, i].join("-")
          rows.push({
            key: arm + "-" + group,
            group,
            a,
            b,
            arena,
            arm,
            slot,
            bottom,
            top,
            arenaVariant: { id, name, initialBounds, terrainStones },
          })
        }
  assert.equal(new Set(rows.map((x) => x.key)).size, rows.length)
  return rows
}
export function identity(row, hashes) {
  const { orders, visibility } = modes[row.arm]
  const revision = (key) =>
    "strategy-revision:workshop:typescript:" +
    localRevisionModifiers(orders, visibility) +
    hashes[orders][key]
  const bottomStrategyRevisionId = revision(row.bottom),
    topStrategyRevisionId = revision(row.top)
  const { seed, bottomPlayerId, topPlayerId, ordinal } = row.slot
  const hex = digest(
    [
      row.arm,
      row.a,
      row.b,
      row.arena,
      bottomStrategyRevisionId,
      topStrategyRevisionId,
    ].join("/"),
  )
  const uuid = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-")
  return {
    matchId:
      "match:match-set:workshop:practice:duel-v1:" + uuid + ":" + ordinal,
    seed,
    bottomPlayerId,
    topPlayerId,
    bottomStrategyRevisionId,
    topStrategyRevisionId,
    arenaVariant: row.arenaVariant,
  }
}
