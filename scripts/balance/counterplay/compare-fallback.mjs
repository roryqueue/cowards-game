// Read only local recordings. Both controls must agree with the published
// manifest, including the exact uncompressed Chronicle bytes.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  decisions,
  evidence,
  metrics,
  publicReplay,
  revisions,
} from "./evidence.mjs"
import { digest, dir, schedule } from "./schedule.mjs"
import { roster } from "./roster.mjs"
import { withLocalFallback } from "./fallback.mjs"
import { counter, fallback } from "./study.mjs"

assert(!counter && !fallback, "Compare from the original study environment")
const read = (path) => JSON.parse(readFileSync(path))
const frozen = read(".planning/v1.43-manifest.json")
const original = revisions()
assert.deepEqual(original, frozen.hashes)
const revised = structuredClone(original)
revised["structured-v1"].scout = digest(
  withLocalFallback(roster("structured-v1").scout),
)
const next = dir + "/fallback"
assert.deepEqual(read(next + "/roster.json"), revised)
const retest = read(".planning/v1.43-fallback.json")
assert.deepEqual(retest.hashes, revised)
assert.deepEqual(retest.versions, frozen.versions)
const totals = { A: {}, D: {}, revised: {} }
const moments = new Map([
  ["scout-local-standard-cross-2", 560],
  ["scout-local-smoke-2", 532],
  ["scout-local-smoke-3", 527],
  ["scout-haven-standard-cross-2", 247],
  ["scout-haven-standard-cross-3", 252],
])

function load(row, revision = false) {
  const { c, status, result, hash, violations } = evidence(
    row,
    revision ? revised : original,
    revision ? next : dir,
  )
  assert.equal(status, "ok", row.key + " " + status)
  assert.deepEqual(c.reproducibility.versions, frozen.versions)
  assert.deepEqual(
    [row.key, c.reproducibility.matchId, status, result, violations, hash],
    (revision ? retest : frozen).attempts.find((a) => a[0] === row.key),
  )
  const actions = decisions(c, row)
  const tally = totals[revision ? "revised" : row.arm]
  const scoutIds = new Set(
    c.snapshots[0].board.soldiers
      .filter((s) => s.ownerPlayerId === "player:duel:a")
      .map((s) => s.id),
  )
  assert.equal(scoutIds.size, 8)
  const scoutLosses = c.events.filter(
    (e) =>
      e.type === "SOLDIER_STONED" &&
      e.payload.reason === "BACKSTAB" &&
      scoutIds.has(e.payload.soldierId),
  ).length
  tally.scoutBackstabLosses = (tally.scoutBackstabLosses ?? 0) + scoutLosses
  for (const [name, count] of Object.entries(metrics(c, actions)))
    tally[name] = (tally[name] ?? 0) + count
  const seq = moments.get(row.group)
  return {
    result,
    actions,
    board: seq && publicReplay(c).states[seq - 1].board,
  }
}
function divergence(reference, updated, checkOrders) {
  const i = reference.actions.findIndex(
    (a, j) => a.stamp !== updated.actions[j]?.stamp,
  )
  if (i === -1) {
    assert.equal(reference.actions.length, updated.actions.length)
    assert.equal(reference.result, updated.result)
    return null
  }
  const a = reference.actions[i],
    b = updated.actions[i]
  assert.equal(a.role, "scout")
  assert.equal(a.seq, b.seq)
  assert.equal(a.soldier, b.soldier)
  assert.deepEqual(a.cells, b.cells)
  if (checkOrders) {
    assert.deepEqual(a.order, b.order)
    assert(occupied(a), "Changed without a visible obstruction")
  }
  return [a.seq, a.type, a.direction, b.type, b.direction].join(" ")
}
function occupied(d) {
  const c = d.cells.find(
    (p) => p.absoluteX === d.order.targetX && p.absoluteY === d.order.targetY,
  )
  return c && (c.dx || c.dy) && !["EMPTY", "UNKNOWN"].includes(c.contents)
}
const results = []
for (const row of schedule().filter((r) => r.arm === "D" && r.a === "scout")) {
  const a = load({ ...row, arm: "A", key: "A-" + row.group }),
    d = load(row),
    r = load(row, true)
  const calls = r.actions.filter((x) => x.role === "scout")
  if (moments.has(row.group)) {
    assert.deepEqual(a.board, r.board)
    assert.deepEqual(d.board, r.board)
  }
  results.push({
    start: row.group,
    A: a.result,
    D: d.result,
    revised: r.result,
    calls: calls.length,
    occupied: calls.filter(occupied).length,
    fromD: divergence(d, r, true),
    fromA: divergence(a, r, false),
  })
}
assert.equal(results.length, 24)
console.table(results)
console.table(totals)
for (const mode of ["A", "D", "revised"]) {
  const points = { W: 1, D: 0.5, L: 0 }
  const changes = results.map((r) => points[r.revised] - points[r[mode]])
  console.log(
    mode,
    results
      .map((r) => r[mode])
      .join("")
      .match(/.{4}/g)
      .join(" "),
    "W/D/L",
    [..."WDL"]
      .map((t) => results.filter((r) => r[mode] === t).length)
      .join("/"),
    "different traces",
    results.filter((r) => r["from" + mode]).length,
    "improved",
    changes.filter((n) => n > 0).length,
    "worse",
    changes.filter((n) => n < 0).length,
  )
}
console.log(
  "Scout calls",
  results.reduce((n, r) => n + r.calls, 0),
  "occupied by another piece or terrain",
  results.reduce((n, r) => n + r.occupied, 0),
)
