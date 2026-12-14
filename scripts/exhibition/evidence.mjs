import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { COMPATIBILITY_VERSIONS } from "@cowards/spec"
import { publicReplay } from "../balance/counterplay/evidence.mjs"
import { digest } from "../balance/counterplay/schedule.mjs"
import { soldiers } from "./design.mjs"

export function checkStart(board, row) {
  assert.deepEqual(board.bounds, row.arenaVariant.initialBounds)
  const byRow = (a, b) => a.y - b.y || a.x - b.x
  assert.deepEqual(
    board.terrainStones.toSorted(byRow),
    row.arenaVariant.terrainStones.toSorted(byRow),
  )
  assert.equal(board.soldiers.length, 16)
  for (const expected of soldiers) {
    const s = board.soldiers.find((x) => x.id === expected.id)
    assert.deepEqual(s.position, expected.position)
    assert.equal(s.status, "ACTIVE")
    assert.equal(s.facing, expected.facing)
    assert.equal(
      s.ownerPlayerId,
      s.id.startsWith("bottom")
        ? row.slot.bottomPlayerId
        : row.slot.topPlayerId,
    )
  }
}
export function verdict(events) {
  const violations = events
    .filter((e) => e.type === "RUNTIME_VIOLATION")
    .map((e) => ({ player: e.context.actingPlayerId, type: e.payload.type }))
  const end = events.at(-1)
  assert.equal(end.type, "MATCH_ENDED")
  const { type, winnerPlayerId } = end.payload
  assert(
    type === "DRAW" ||
      (type === "WIN" &&
        ["player:duel:a", "player:duel:b"].includes(winnerPlayerId)),
  )
  return {
    status: violations.length ? "player violation" : "ok",
    violations,
    result:
      type === "DRAW" ? "D" : winnerPlayerId === "player:duel:a" ? "W" : "L",
  }
}
export const rawPath = (dir, key) => dir + "/raw/" + key + ".gz"
export const rawBytes = (dir, key) =>
  gunzipSync(readFileSync(rawPath(dir, key)))
export function verify(row, bytes) {
  const c = JSON.parse(bytes)
  const r = c.reproducibility,
    m = row.match
  assert.equal(r.matchId, m.matchId)
  assert.equal(r.arenaVariantId, m.arenaVariant.id)
  assert.equal(r.seed, m.seed)
  assert.deepEqual(r.versions, COMPATIBILITY_VERSIONS)
  assert.deepEqual(r.strategyRevisionIds, [
    m.bottomStrategyRevisionId,
    m.topStrategyRevisionId,
  ])
  const replay = publicReplay(c)
  checkStart(replay.states[0].board, row)
  for (const snapshot of c.snapshots)
    assert.deepEqual(replay.states[snapshot.sequence].board, snapshot.board)
  return { replay, record: { ...verdict(c.events), sha: digest(bytes) } }
}
