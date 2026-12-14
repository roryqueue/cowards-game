// Operator only. Print a short private explanation alongside each public
// Action reference. Do not copy these observations into the shared replay.
import assert from "node:assert/strict"
import { boardCell } from "../../../apps/web/app/workshop/solo-review.ts"
import { decisions, evidence, publicReplay, revisions } from "./evidence.mjs"
import { schedule } from "./schedule.mjs"
const [group, arms, sequence] = process.argv.slice(2)
const rows = schedule()
const hashes = revisions()
let before
for (const arm of arms) {
  const row = rows.find((r) => r.group === group && r.arm === arm)
  assert(row)
  const { c, result } = evidence(row, hashes)
  const { states } = publicReplay(c)
  const actions = decisions(c, row)
  const focus = actions.find((d) => d.seq === Number(sequence))
  assert(focus, "Expected an Action sequence")
  const board = states[focus.seq - 1].board
  if (before) assert.deepEqual(before, board, "Different pre-Action boards")
  before = board
  console.log(row.key, c.reproducibility.matchId, result)
  const symbols = {
    EMPTY: ".",
    WALL: "×",
    TERRAIN_STONE: "#",
    FRIENDLY_STONE: "b",
    ENEMY_STONE: "o",
    UNKNOWN: "?",
  }
  function render(c) {
    return (
      symbols[c.contents] ??
      (c.contents === "ENEMY_ACTIVE" ? c.facing[0].toLowerCase() : c.facing[0])
    )
  }
  const sight = focus.cells.map(render)
  const actual = focus.cells.map((p) =>
    render(boardCell(board, focus.soldier, p.absoluteX, p.absoluteY)),
  )
  console.log("Sight   Board")
  for (let i = 0; i < 25; i += 5)
    console.log(
      sight.slice(i, i + 5).join(""),
      " ",
      actual.slice(i, i + 5).join(""),
    )
  console.log("Round order", JSON.stringify(focus.order))
  for (const d of actions.filter(
    (d) =>
      d.soldier === focus.soldier &&
      d.round === focus.round &&
      d.phase === focus.phase,
  ))
    console.log(
      d.seq,
      d.phase,
      d.round,
      d.cycle,
      d.soldier,
      d.x,
      d.y,
      d.facing,
      d.type,
      d.direction,
      d.effect,
      d.landing ?? "",
    )
  for (const e of c.events.slice(focus.seq, focus.seq + 60))
    if (
      [
        "PUSH_RESOLVED",
        "PUSH_BLOCKED",
        "SOLDIER_STONED",
        "SOLDIER_FELL",
      ].includes(e.type)
    )
      console.log(e.sequence, e.type, e.payload)
}
