// Build local, portable Action replays from the product's public projection.
// The private recording and its observations never enter the HTML.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { evidence, publicReplay, revisions } from "./evidence.mjs"
import { schedule, dir, modes } from "./schedule.mjs"
const hashes = revisions()
const rows = schedule()
const template = readFileSync(new URL("replay.html", import.meta.url), "utf8")
for (const spec of process.argv.slice(2)) {
  const [key, focus] = spec.split("@")
  const row = rows.find((r) => r.key === key)
  assert(row)
  const { c, status } = evidence(row, hashes)
  assert.equal(status, "ok")
  const { projection, states, metadata } = publicReplay(c)
  const { orders, visibility } = modes[row.arm]
  const frames = []
  for (const e of projection.events) {
    if (
      e.type !== "ACTION_EMITTED" &&
      e.type !== "MATCH_ENDED" &&
      e.type !== "MATCH_STARTED"
    )
      continue
    const i = e.sequence
    const { board } = states[Math.max(i - 1, 0)]
    const { phaseNumber, roundNumber, cycleIndex, soldierId } = e.context
    const action = e.payload.action
    let description = i ? "End of Match" : "Match start"
    if (action) {
      const effects = []
      for (let j = i + 1; j < projection.events.length; j++) {
        const next = projection.events[j]
        if (next.type === "CYCLE_ENDED" || next.type === "CYCLE_STARTED") break
        if (next.type === "SOLDIER_STONED" || next.type === "SOLDIER_FELL")
          effects.push(next.payload.soldierId + " · " + next.payload.reason)
        else if (j === i + 1) effects.push(next.type)
      }
      description = [action.type, action.direction, ...effects]
        .filter(Boolean)
        .join(" · ")
        .replaceAll("_", " ")
    }
    frames.push({
      i,
      label: action
        ? "Phase " +
          phaseNumber +
          " · Round " +
          roundNumber +
          " · Cycle " +
          (cycleIndex + 1)
        : description,
      actor: soldierId,
      description,
      inset: board.bounds.minX,
      terrain: board.terrainStones.map((p) => [p.x, p.y]),
      pieces: board.soldiers.flatMap((s) =>
        s.position
          ? [
              [
                s.id,
                s.position.x,
                s.position.y,
                s.status === "STONE" ? "STONE" : s.facing,
              ],
            ]
          : [],
      ),
    })
  }
  const index = focus ? frames.findIndex((f) => f.i === Number(focus)) : 0
  assert(index >= 0)
  const data = {
    id: metadata.matchId,
    arena: row.arenaVariant.name,
    bottom: row.bottom,
    top: row.top,
    orders,
    visibility,
    index,
    frames,
  }
  const html = template.replace(/\/\*REPLAY\*\/\s*null/, () =>
    JSON.stringify(data).replaceAll("<", "\\u003c"),
  )
  assert(html.includes(metadata.matchId))
  writeFileSync(dir + "/" + key + ".html", html)
  console.log(key, frames.length - 2, "Actions")
}
