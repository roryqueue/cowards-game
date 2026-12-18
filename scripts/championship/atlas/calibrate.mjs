// Trusted, fixed probes only. No source files, entrant IDs or user callbacks.
import assert from "node:assert/strict"
import { simulate } from "../authors/sdk.mjs"
import { cell, reachable } from "./geometry.mjs"
const active = (s) => s.status === "ACTIVE"
const distance = (x, y) => Math.abs(x) + Math.abs(y)
const directions = [
  ["UP", 0, -1],
  ["RIGHT", 1, 0],
  ["LEFT", -1, 0],
  ["DOWN", 0, 1],
]
function script(role, stats) {
  return {
    selectActivations({ board, mySoldiers, enemySoldiers, activationCount }) {
      const mine = mySoldiers.filter(active),
        foes = enemySoldiers.filter(active)
      const blocked = new Set(
        [
          ...board.terrainStones,
          ...board.soldiers
            .filter((s) => s.status === "STONE")
            .map((s) => s.position),
        ].map(cell),
      )
      if (
        foes.length &&
        mine.length &&
        !mine.some((s) => {
          const seen = reachable(blocked, board.bounds.minX, cell(s.position))
          return foes.some((e) => seen.has(cell(e.position)))
        })
      )
        stats.sealed = true
      function score({ position: { x, y } }) {
        if (role === "guard") return Math.min(x, 11 - x, y, 11 - y)
        if (role === "rescue") return -Math.min(x, 11 - x, y, 11 - y)
        return -Math.min(
          ...foes.map((e) => distance(x - e.position.x, y - e.position.y)),
        )
      }
      const orders = mine
        .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))
        .slice(0, activationCount)
      return {
        activationOrders: orders.map((s) => ({ soldierId: s.id })),
        strategyMemory: null,
      }
    },
    soldierBrain({
      self,
      awarenessGrid,
      hasAdvancedThisActivation,
      cycleIndex,
    }) {
      const at = (x, y) => awarenessGrid.cells[12 + y * 5 + x].contents
      const { x, y } = self.position
      let best = -Infinity,
        action = { type: "WAIT" }
      for (const [direction, dx, dy] of directions) {
        const front = at(dx, dy)
        if (front === "ENEMY_ACTIVE") {
          stats.contact = true
          if (at(2 * dx, 2 * dy) === "EMPTY" || at(2 * dx, 2 * dy) === "WALL") {
            best = 100
            action = { type: "MOVE", direction }
          }
        }
        if (front !== "EMPTY" || hasAdvancedThisActivation || cycleIndex > 2)
          continue
        const center = distance(x + dx - 5.5, y + dy - 5.5)
        const value =
          role === "press"
            ? -dy * 3 - center / 4
            : role === "guard"
              ? -center
              : Math.min(x + dx, 11 - x - dx, y + dy, 11 - y - dy) - dy / 2
        if (value > best) {
          best = value
          action = { type: "MOVE", direction }
        }
      }
      return { action, soldierMemory: null }
    },
  }
}
export function trial(b, i) {
  const stats = { contact: false, sealed: false }
  const starts =
    i < 8
      ? b.atlasStarts
      : [
          ...b.atlasStarts.slice(0, 8).reverse(),
          ...b.atlasStarts.slice(8).reverse(),
        ]
  const { events, outcome, slot } = simulate(
    script(i >= 4 && i < 8 ? "guard" : "press", stats),
    script("rescue", stats),
    { ordinal: i % 4, stones: b.terrainStones, starts },
  )
  assert(
    events.at(-1).type === "MATCH_ENDED" &&
      !events.some((e) => e.type === "RUNTIME_VIOLATION"),
    "Incomplete calibration",
  )
  const actors = new Set()
  let early = false,
    contraction = 0,
    shrinks = 0
  const lost = { bottom: new Set(), top: new Set() }
  for (const { type, payload: p } of events) {
    if (type === "ACTION_EMITTED") actors.add(p.soldierId.split("-")[0])
    if (type === "CONTRACTION_RESOLVED") shrinks++
    if (type === "SOLDIER_STONED" || type === "SOLDIER_FELL") {
      if (p.reason === "BOARD_CONTRACTION") contraction++
      else if (!shrinks) lost[p.soldierId.split("-")[0]].add(p.soldierId)
      if (actors.size < 2) early = true
    }
  }
  const winner = outcome.winnerPlayerId
  return {
    ...stats,
    early,
    wipe: Math.max(lost.bottom.size, lost.top.size) === 8,
    contraction,
    shrinks,
    side: !winner ? "draw" : winner === slot.bottomPlayerId ? "bottom" : "top",
    initiative: !winner
      ? "draw"
      : winner === slot.initialInitiativePlayerId
        ? "first"
        : "second",
  }
}
export function summary(rows) {
  assert.equal(rows.length, 12)
  for (const row of rows)
    assert(
      ["contact", "sealed", "early", "wipe"].every(
        (k) => typeof row?.[k] === "boolean",
      ) &&
        ["bottom", "top", "draw"].includes(row.side) &&
        ["first", "second", "draw"].includes(row.initiative) &&
        (row.side === "draw") === (row.initiative === "draw") &&
        Number.isInteger(row.contraction) &&
        row.contraction >= 0 &&
        Number.isInteger(row.shrinks) &&
        row.shrinks >= 0,
      "Incomplete calibration result",
    )
  const ordinary = rows.slice(0, 8)
  const count = (fn) => ordinary.filter(fn).length
  const changes = (start) =>
    rows.slice(0, 4).filter((r, i) => r.side !== rows[i + start].side).length
  const warnings = []
  for (const k of ["early", "wipe"])
    if (rows.some((r) => r[k])) warnings.push(k)
  if (count((r) => !r.contact) >= 4) warnings.push("low contact")
  if (count((r) => r.sealed) >= 4) warnings.push("sealed")
  for (const key of ["bottom", "top", "first", "second"])
    if (count((r) => r.side === key || r.initiative === key) >= 7)
      warnings.push(key + " dominance")
  return {
    warnings,
    contacts: count((r) => r.contact),
    seals: count((r) => r.sealed),
    bottom: count((r) => r.side === "bottom"),
    top: count((r) => r.side === "top"),
    first: count((r) => r.initiative === "first"),
    contraction: ordinary.reduce((n, r) => n + r.contraction, 0),
    approachChanges: changes(4),
    idChanges: changes(8),
  }
}
