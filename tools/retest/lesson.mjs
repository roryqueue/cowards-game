import { format } from "prettier"
// node --import tsx tools/retest/lesson.mjs
// Freeze only rendered cells, so the browser needs no rules implementation.
import { writeFileSync } from "node:fs"
import { resolveContraction } from "../../packages/engine/src/contraction.ts"
import { resolveAction } from "../../packages/engine/src/movement.ts"
import { resolveBackstabBoundary } from "../../packages/engine/src/backstab.ts"
import assert from "node:assert/strict"

const unit = (id, x, facing) => ({
  id,
  ownerPlayerId: id,
  position: { x, y: 5 },
  facing,
  status: "ACTIVE",
  lastSuccessfulMoveDirection: null,
  soldierMemory: {},
})
const start = {
  bounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
  terrainStones: [],
  players: [{ id: "Blue" }, { id: "Orange" }],
  soldiers: [unit("Blue", 5, "DOWN"), unit("Orange", 6, "UP")],
}
const act = (type, direction) =>
  resolveAction(start, "Orange", { type, direction }, { advanced: false })
const push = act("MOVE", "LEFT")
const turned = act("TURN", "RIGHT")
const stab = resolveBackstabBoundary(turned.state, "cycle-end")
const edge = {
  ...start,
  soldiers: [unit("Blue", 0, "RIGHT"), unit("Orange", 3, "UP")],
}
const shrink = resolveContraction(edge)
assert(push.advanced && push.events.some((e) => e.type === "PUSH_RESOLVED"))
assert.equal(stab.state.soldiers[1].status, "STONE")
assert.equal(shrink.state.soldiers[0].status, "FALLEN")
function row(state, left = 3) {
  return Array.from({ length: 5 }, (_, i) => {
    const x = left + i
    if (x < state.bounds.minX) return "gone"
    const unit = state.soldiers.find((s) => s.position?.x === x)
    if (!unit) return ""
    return unit.status === "STONE"
      ? "STONE"
      : unit.id +
          " " +
          { DOWN: "↓", RIGHT: "→", LEFT: "←", UP: "↑" }[unit.facing]
  })
}
const frames = [
  [row(start), row(push.state)],
  [row(turned.state), row(stab.state)],
  [row(edge, 0), row(shrink.state, 0)],
]
writeFileSync(
  new URL("../../apps/web/app/learn/frames.ts", import.meta.url),
  await format(
    "// Generated with node --import tsx tools/retest/lesson.mjs\nexport const frames = " +
      JSON.stringify(frames, null, 2) +
      "\n",
    { parser: "typescript", semi: false },
  ),
)
