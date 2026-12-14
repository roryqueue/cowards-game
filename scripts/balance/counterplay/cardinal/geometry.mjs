// Hold the board and turn fixed to separate the size of the shadow from
// changes in play. These are observation counts, never additional outcomes.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { createAwarenessGrid } from "@cowards/engine"
import {
  evidence,
  publicReplay,
} from "../../scripts/balance/counterplay/evidence.mjs"
import { schedule, modes } from "./scripts/balance/counterplay/schedule.mjs"

const frozen = JSON.parse(readFileSync(".planning/v1.43-manifest.json"))
const vec = { UP: [0, -1], LEFT: [-1, 0], RIGHT: [1, 0], DOWN: [0, 1] }
const variants = [..."DGEHF"]
const totals = Object.fromEntries(
  variants.map((a) => [
    a,
    {
      calls: 0,
      unknown: 0,
      obscured: 0,
      enemies: 0,
      hidden: 0,
      enemyHidden: 0,
      approaches: 0,
      unseenApproaches: 0,
      pushes: 0,
      blind: 0,
    },
  ]),
)
const examples = []
for (const row of schedule(undefined, ["D"])) {
  const { c, hash } = evidence(row, frozen.hashes, "../counterplay")
  assert.equal(hash, frozen.attempts.find((t) => t[0] === row.key)[5])
  const { states, projection } = publicReplay(c)
  for (const e of projection.events) {
    if (e.type !== "ACTION_EMITTED") continue
    const { board } = states[e.sequence - 1]
    const self = board.soldiers.find((s) => s.id === e.context.soldierId)
    const clear = createAwarenessGrid(board, self).cells
    const empty = (x, y) =>
      clear.some((p) => p.dx === x && p.dy === y && p.contents === "EMPTY")
    const enemies = clear.filter((p) => p.contents === "ENEMY_ACTIVE")
    // Can the actor reach that enemy's empty rear with one or two ordinary
    // moves on a stationary board? Require room in this Activation.
    const approaches = enemies.filter((p) => {
      const [u, v] = vec[p.facing],
        x = p.dx - u,
        y = p.dy - v
      const k = Math.abs(x) + Math.abs(y)
      if (k > 2 || k + e.context.cycleIndex > 12 || !empty(x, y)) return false
      const [a, b] = vec[self.lastSuccessfulMoveDirection] ?? [0, 0]
      return Object.values(vec).some(
        ([l, r]) =>
          l * a + r * b !== -1 &&
          empty(l, r) &&
          Math.abs(x - l) + Math.abs(y - r) === k - 1,
      )
    })
    const pushed = projection.events[e.sequence + 1].type === "PUSH_RESOLVED"
    const [dx, dy] = vec[e.payload.action.direction] ?? [0, 0]
    for (const arm of variants) {
      const t = totals[arm]
      const shadow = createAwarenessGrid(
        board,
        self,
        modes[arm].visibility,
      ).cells.filter((p) => p.contents === "UNKNOWN")
      const unseen = (c) => shadow.some((p) => p.dx === c.dx && p.dy === c.dy)
      t.calls++
      t.unknown += shadow.length
      t.obscured += Number(shadow.length > 0)
      t.enemies += enemies.length
      t.hidden += enemies.filter(unseen).length
      t.enemyHidden += Number(enemies.some(unseen))
      t.approaches += Number(approaches.length > 0)
      if (approaches.some(unseen)) {
        t.unseenApproaches++
        if (arm === "E")
          examples.push([
            row.key,
            e.sequence,
            e.context.soldierId,
            e.payload.action,
          ])
      }
      if (pushed) {
        t.pushes++
        t.blind += Number(unseen({ dx: 2 * dx, dy: 2 * dy }))
      }
    }
  }
}
assert.equal(totals.H.blind, totals.F.blind)
assert.equal(totals.G.blind + totals.E.blind, 0)
console.table(totals)
writeFileSync("geometry.json", JSON.stringify(totals, null, 2) + "\n")
writeFileSync("approaches.json", JSON.stringify(examples))
