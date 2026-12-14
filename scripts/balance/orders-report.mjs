// Read private local Chronicles. Only aggregate results leave this process.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { duelSlot } from "@cowards/spec"

const models = ["json", "structured", "byte", "wide"]
const paths = process.argv.slice(2)
if (!paths.length) paths.push(".strategy-lab/orders-v1")
const rows = new Map()
const hashes = new Map()
for (const path of paths)
  for (const file of readdirSync(path).filter((n) => n.endsWith(".json"))) {
    const { key, match } = JSON.parse(readFileSync(path + "/" + file))
    const [model, a, b, arena, slot] = key.split("_")
    assert(models.includes(model) && !rows.has(key))
    const start = duelSlot(Number(slot))
    for (const k of ["seed", "bottomPlayerId", "topPlayerId"])
      assert.equal(match[k], start[k])
    const id = key.slice(model.length + 1)
    const row = { model, id, a, b, arena, slot }
    rows.set(key, row)
    for (const side of ["bottom", "top"]) {
      const role = match[side + "PlayerId"].endsWith(":a") ? a : b
      const rev = match[side + "StrategyRevisionId"]
      assert.equal(rev.includes(":structured-v1:"), model === "structured")
      const policy = model + "-" + role
      if (hashes.has(policy)) assert.equal(hashes.get(policy), rev)
      hashes.set(policy, rev)
    }
    const stem = path + "/" + key
    if (existsSync(stem + ".error")) {
      row.failure = readFileSync(stem + ".error", "utf8")
      continue
    }
    if (!existsSync(stem + ".gz")) continue
    const c = JSON.parse(gunzipSync(readFileSync(stem + ".gz")))
    assert.equal(c.reproducibility.arenaVariantId, match.arenaVariant.id)
    assert.deepEqual(c.reproducibility.strategyRevisionIds, [
      match.bottomStrategyRevisionId,
      match.topStrategyRevisionId,
    ])
    const outcome = c.snapshots.at(-1).outcome
    assert(["WIN", "DRAW"].includes(outcome.type))
    row.result =
      outcome.type === "DRAW"
        ? "D"
        : outcome.winnerPlayerId === "player:duel:a"
          ? "W"
          : "L"
    const slots = new Map()
    const trace = []
    let pushes = 0,
      backstabs = 0,
      advances = 0
    for (const e of c.events) {
      assert.notEqual(e.type, "RUNTIME_VIOLATION")
      if (e.type === "PUSH_RESOLVED") pushes++
      if (e.type === "MOVE_ADVANCED") advances++
      if (e.type === "SOLDIER_STONED" && e.payload.reason === "BACKSTAB")
        backstabs++
      if (e.type !== "ACTION_EMITTED") continue
      const { activationId: aid, actingPlayerId: owner, soldierId } = e.context
      const priv = c.private.byPlayerId[owner]
      const before = c.events[e.sequence - 1]
      assert.equal(before.type, "AWARENESS_GRID_OBSERVED")
      const {
        objectivePayload: order,
        awarenessGrid: { cells },
      } = priv[before.privateRef]
      const { primary, stale } = priv[e.privateRef].soldierMemory
      const role = owner === "player:duel:a" ? a : b
      if (role === "local") assert.equal(order, undefined)
      else if (model === "byte")
        assert(Number.isInteger(order) && order >= 0 && order <= 255)
      else if (model !== "json") {
        assert.deepEqual(Object.keys(order), ["targetX", "targetY", "signal"])
        assert(
          Number.isInteger(order.signal) &&
            order.signal >= 0 &&
            order.signal <= (model === "wide" ? 255 : 15),
        )
      }
      const s = slots.get(aid) ?? {
        role,
        actions: [],
        order,
        displaced: false,
        detour: false,
        arrived: false,
      }
      assert.deepEqual(order, s.order)
      const cell = cells.find(
        (z) => z.absoluteX === primary.x && z.absoluteY === primary.y,
      )
      const here = cell === cells[12]
      s.arrived ||= here
      // Exclude self-arrival. Require a previously observed empty destination,
      // a new blocker, and then an actual side step to count a detour.
      if (s.previous === "EMPTY" && stale && !here) s.displaced = true
      s.previous = cell?.contents
      const { type, direction } = e.payload.action
      const action = type + "-" + direction
      if (
        s.displaced &&
        stale &&
        !here &&
        type === "MOVE" &&
        c.events[e.sequence + 1]?.type === "MOVE_ADVANCED"
      ) {
        const { dx, dy } = cell
        const dot = { UP: -dy, DOWN: dy, RIGHT: dx, LEFT: -dx }[direction]
        if (dot <= 0) s.detour = true
      }
      trace.push([aid, soldierId, action])
      if (s.actions.at(-1) !== action) s.actions.push(action)
      slots.set(aid, s)
    }
    const all = [...slots.values()]
    const ordered = all.filter((s) => s.role !== "local")
    Object.assign(row, {
      trace: createHash("sha256").update(JSON.stringify(trace)).digest("hex"),
      pushes,
      backstabs,
      advances,
      patterns: new Set(all.map((s) => s.actions.join(","))).size,
      activations: all.length,
      ordered: ordered.length,
      arrived: ordered.filter((s) => s.arrived).length,
      occupied: ordered.filter((s) => s.displaced).length,
      detour: ordered.filter((s) => s.detour).length,
    })
  }
const starts = [...new Set([...rows.values()].map((r) => r.id))].sort()
const common = starts.filter((id) =>
  models.every((m) => rows.get(m + "_" + id)?.result),
)
console.log("attempts", rows.size, "complete starts", common.length)
for (const [key, row] of rows)
  if (!row.result) console.log(key, row.failure ?? "pending")
for (const id of starts)
  console.log(
    id,
    models.map((model) => rows.get(model + "_" + id)?.result ?? "-").join(""),
  )
for (const model of models) {
  const set = common.map((id) => rows.get(model + "_" + id))
  const total = Object.fromEntries(
    [
      "pushes",
      "backstabs",
      "advances",
      "patterns",
      "activations",
      "ordered",
      "arrived",
      "occupied",
      "detour",
    ].map((k) => [k, set.reduce((sum, r) => sum + r[k], 0)]),
  )
  console.log(model, JSON.stringify(total))
  for (const other of models.slice(0, models.indexOf(model))) {
    const same = (k) =>
      set.filter((row) => row[k] === rows.get(other + "_" + row.id)[k]).length
    console.log(
      "same as",
      other,
      "result",
      same("result"),
      "action trace",
      same("trace"),
    )
  }
}
