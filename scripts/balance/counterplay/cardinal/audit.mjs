// Execute from the private snapshot created by prepare.sh. No Strategy execution.
import assert from "node:assert/strict"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { boardCell } from "./apps/web/app/workshop/solo-review.ts"
import * as experimental from "./scripts/balance/counterplay/evidence.mjs"
import * as original from "../../scripts/balance/counterplay/evidence.mjs"
import {
  schedule,
  modes,
  dir,
  digest,
} from "./scripts/balance/counterplay/schedule.mjs"
import { revisionVisibility } from "@cowards/spec"

const frozen = JSON.parse(readFileSync(".planning/v1.43-manifest.json"))
const arms = process.argv[2] ?? "DEFGH"
assert(/^[DEFGH]+$/.test(arms))
mkdirSync("audit", { recursive: true })
const at = (board, x, y) =>
  board.soldiers.find((s) => s.position?.x === x && s.position.y === y)
function inspect(actions, states, arm) {
  const tally = {
    obscured: 0,
    enemyHidden: 0,
    enemyRevealed: 0,
    immediateRear: 0,
    blockedByAlly: 0,
    blockedByStone: 0,
    blockedByEnemy: 0,
  }
  const last = new Map(),
    trace = []
  for (const d of actions) {
    const board = states[d.seq - 1].board
    assert.equal(d.cells.length, 25)
    assert.equal(at(board, d.x, d.y).id, d.soldier)
    const unseen = new Map()
    for (const [i, p] of d.cells.entries()) {
      const { absoluteX: x, absoluteY: y, dx, dy } = p
      assert.equal(dx, (i % 5) - 2)
      assert.equal(dy, Math.floor(i / 5) - 2)
      assert.equal(x, d.x + dx)
      assert.equal(y, d.y + dy)
      const actual = boardCell(board, d.soldier, x, y)
      // Compute the expected mask from the reconstructed board, independently
      // of the kernel's inner-ring array indexing.
      let obscure = false
      if (
        arm !== "D" &&
        actual.contents !== "WALL" &&
        Math.max(Math.abs(dx), Math.abs(dy)) === 2
      ) {
        const straight = dx === 0 || dy === 0
        if (straight || "EF".includes(arm)) {
          const near = boardCell(
            board,
            d.soldier,
            d.x + (Math.abs(dx) === 2 ? Math.sign(dx) : 0),
            d.y + (Math.abs(dy) === 2 ? Math.sign(dy) : 0),
          )
          obscure =
            near.contents.endsWith("_STONE") ||
            ("FH".includes(arm) && near.contents.endsWith("_ACTIVE"))
        }
      }
      assert.equal(p.contents, obscure ? "UNKNOWN" : actual.contents)
      if (obscure) {
        assert.equal(Object.keys(p).length, 5)
        if (actual.contents === "ENEMY_ACTIVE")
          unseen.set(x + "," + y, at(board, x, y).id)
      } else assert.equal(p.facing, actual.facing)
    }
    if (d.shadow) tally.obscured++
    if (unseen.size) tally.enemyHidden++
    if (d.effect === "PUSH_BLOCKED") {
      assert.equal(d.landing, "UNKNOWN")
      const target = boardCell(
        board,
        d.soldier,
        2 * d.toX - d.x,
        2 * d.toY - d.y,
      ).contents
      if (target.endsWith("_STONE")) tally.blockedByStone++
      else if (target === "FRIENDLY_ACTIVE") tally.blockedByAlly++
      else {
        assert.equal(target, "ENEMY_ACTIVE")
        tally.blockedByEnemy++
      }
    }
    const prev = last.get(d.soldier)
    let reveal = false
    if (d.reveal && prev) {
      for (const p of d.cells.filter((p) => p.contents === "ENEMY_ACTIVE")) {
        const x = p.absoluteX,
          y = p.absoluteY
        if (prev.get(x + "," + y) === at(board, x, y).id) {
          reveal = true
          break
        }
      }
    }
    if (reveal) tally.enemyRevealed++
    if (reveal && d.rearAfterReveal) tally.immediateRear++
    last.set(d.soldier, unseen)
    trace.push({
      stamp: d.stamp,
      seq: d.seq,
      board: digest(JSON.stringify(board)),
      role: d.role,
      action: d.type + " " + (d.direction ?? ""),
      effect: d.effect,
      shadow: d.shadow,
      hidden: unseen.size,
      reveal,
    })
  }
  return { tally, trace }
}
for (const row of schedule(undefined, [...arms])) {
  const existing = "DEF".includes(row.arm)
  const reader = existing ? original : experimental
  const { c, status, result, hash, violations } = reader.evidence(
    row,
    frozen.hashes,
    existing ? "../counterplay" : dir,
  )
  assert.equal(status, "ok", row.key + " " + status)
  assert.deepEqual(c.reproducibility.versions, frozen.versions)
  for (const rev of c.reproducibility.strategyRevisionIds)
    assert.equal(revisionVisibility(rev), modes[row.arm].visibility)
  const entry = [
    row.key,
    c.reproducibility.matchId,
    status,
    result,
    violations,
    hash,
  ]
  if (existing)
    assert.deepEqual(
      entry,
      frozen.attempts.find((a) => a[0] === row.key),
    )
  const actions = reader.decisions(c, row)
  const { states } = reader.publicReplay(c)
  const { tally, trace } = inspect(actions, states, row.arm)
  const stats = { ...reader.metrics(c, actions), ...tally }
  assert.equal(
    stats.blocked,
    tally.blockedByAlly + tally.blockedByEnemy + tally.blockedByStone,
  )
  const record = { entry, stats, trace }
  writeFileSync("audit/" + row.key + ".json", JSON.stringify(record))
  console.log(row.key, result, stats.decisions, stats.obscured, stats.blocked)
}
