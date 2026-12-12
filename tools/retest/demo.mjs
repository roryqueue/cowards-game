// Run from the repo root with node --import tsx tools/retest/demo.mjs
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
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
const state = {
  bounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
  terrainStones: [],
  soldiers: [unit("Blue", 5, "DOWN"), unit("Coral", 6, "UP")],
}
const rule = (type, direction) =>
  resolveAction(state, "Coral", { type, direction }, { advanced: false })
const push = rule("MOVE", "LEFT")
const turn = rule("TURN", "RIGHT")
const after = resolveBackstabBoundary(turn.state, "cycle-end")
assert(push.events.some((e) => e.type === "PUSH_RESOLVED"))
assert(after.events.some((e) => e.type === "BACKSTAB_RESOLVED"))
assert.equal(after.state.soldiers[1].status, "STONE")
const pushed = resolveBackstabBoundary(push.state, "cycle-end")
assert.equal(pushed.events.length, 0)
const rows = [state, pushed.state, state, turn.state, after.state].map((s) =>
  s.soldiers.map(({ position, facing, status }) => [
    position.x,
    position.y,
    status === "STONE"
      ? "S"
      : { DOWN: "↓", UP: "↑", LEFT: "←", RIGHT: "→" }[facing],
  ]),
)

const template = readFileSync(new URL("./demo.html", import.meta.url), "utf8")
const html = template.replace("__FRAMES__", JSON.stringify(rows))
createServer((req, res) => {
  if (req.url !== "/") {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  })
  res.end(html)
}).listen(0, "127.0.0.1", function () {
  console.log("http://127.0.0.1:" + this.address().port + "/")
})
