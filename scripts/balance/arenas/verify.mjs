import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { digest } from "../counterplay/schedule.mjs"
const { publicReplay } = await import(
  snapshot + "scripts/balance/counterplay/evidence.mjs"
)
import { COMPATIBILITY_VERSIONS } from "@cowards/spec"
import { snapshot, stemFor, original } from "./design.mjs"

export function checkOpening(board, row) {
  const { setup, slot } = row
  assert.deepEqual(board.bounds, setup.initialBounds)
  const byRow = (a, b) => a.y - b.y || a.x - b.x
  assert.deepEqual(board.terrainStones.toSorted(byRow), setup.terrainStones)
  assert.equal(board.soldiers.length, 16)
  for (const expected of setup.soldiers) {
    const soldier = board.soldiers.find((s) => s.id === expected.id)
    const {
      id,
      position,
      facing,
      status,
      ownerPlayerId,
      lastSuccessfulMoveDirection,
    } = soldier
    assert.deepEqual({ id, position, facing, status }, expected)
    assert.equal(
      ownerPlayerId,
      id.startsWith("bottom") ? slot.bottomPlayerId : slot.topPlayerId,
    )
    assert.equal(lastSuccessfulMoveDirection, null)
  }
}
export function verify(
  row,
  raw = gunzipSync(readFileSync(stemFor(row) + ".gz")),
) {
  const c = JSON.parse(raw)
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
  assert.equal(c.events.at(-1).type, "MATCH_ENDED")
  const replay = publicReplay(c) // Includes bounds checks on every reconstructed frame.
  checkOpening(replay.states[0].board, row)
  for (const snapshot of c.snapshots)
    assert.deepEqual(replay.states[snapshot.sequence].board, snapshot.board)
  const hash = digest(raw)
  const violations = c.events.filter(
    (e) => e.type === "RUNTIME_VIOLATION",
  ).length
  if (
    !violations &&
    row.setup.key === "smoke" &&
    original.versions.spec === r.versions.spec
  ) {
    const control = original.attempts.find((a) => a[1] === m.matchId)
    assert.equal(
      hash,
      control[5],
      "Smoke diverged from the original Structured recording",
    )
  }
  return { c, replay, hash, violations }
}
