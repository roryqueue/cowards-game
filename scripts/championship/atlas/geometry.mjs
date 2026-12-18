import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { atlasGeometry } from "@cowards/spec"
import { board } from "../authors/sdk.mjs"
import known from "./released.json" with { type: "json" }

export const cell = ({ x, y }) => 12 * y + x
export const point = (n) => ({ x: n % 12, y: Math.floor(n / 12) })
export const turn = ({ x, y }) => ({ x: 11 - x, y: 11 - y })
const ordered = (points) => points.map(cell).sort((a, b) => a - b)
const same = (a, b) => JSON.stringify(ordered(a)) === JSON.stringify(ordered(b))
export const symmetric = ({ atlasStarts: s, terrainStones: t }) =>
  same(t, t.map(turn)) && same(s.slice(0, 8).map(turn), s.slice(8))
// Facing is fixed by physical side. A half-turn exchanges UP and DOWN.
// Ignore IDs and even the formation in the stricter terrain veto.
export function shape(points) {
  const images = []
  for (let i = 0; i < 4; i++) {
    images.push(
      ordered(points),
      ordered(points.map(({ x, y }) => ({ x: 11 - x, y }))),
    )
    points = points.map(({ x, y }) => ({ x: y, y: 11 - x }))
  }
  return createHash("sha256")
    .update(images.map((a) => JSON.stringify(a)).sort()[0])
    .digest("hex")
}
export const released = () => new Set(known)
export const neighbors = (n) => [
  n - 12,
  n + 12,
  ...(n % 12 ? [n - 1] : []),
  ...(n % 12 === 11 ? [] : [n + 1]),
]
export const ring = ({ x, y }) => Math.min(x, 11 - x, y, 11 - y)
export function reachable(blocked, inset, start) {
  const seen = new Set([start])
  for (const n of seen)
    for (const k of neighbors(n))
      if (!blocked.has(k) && ring(point(k)) >= inset) seen.add(k)
  return seen
}
export function screen(b) {
  const terrain = new Set(b.terrainStones.map(cell)),
    starts = b.atlasStarts.map(cell)
  const occupied = new Set([...terrain, ...starts])
  const exits = starts.map(
    (n) =>
      neighbors(n).filter((k) => k >= 0 && k < 144 && !occupied.has(k)).length,
  )
  assert(Math.min(...exits) > 0, "pinned")
  const routes = []
  for (let d = 0; d <= 5; d++) {
    const open = Array.from({ length: 12 - 2 * d }, (_, i) => i + d).filter(
      (x) => !terrain.has(60 + x) && !terrain.has(72 + x),
    )
    routes.push(open.length)
    assert(open.length >= 2, "crossings")
    const seen = reachable(terrain, d, 65)
    assert(
      seen.size ===
        (12 - 2 * d) ** 2 - b.terrainStones.filter((p) => ring(p) >= d).length,
      "disconnected",
    )
  }
  return {
    symmetric: symmetric(b),
    stones: terrain.size,
    exits,
    routes,
    frontGap: Math.min(
      ...b.atlasStarts
        .slice(0, 8)
        .flatMap((a) =>
          b.atlasStarts.slice(8).map((z) => Math.abs(a.x - z.x) + a.y - z.y),
        ),
    ),
  }
}
export function layout({
  name,
  terrain,
  formation,
  atlasStarts,
  terrainStones,
}) {
  assert(
    typeof name === "string" &&
      /^[a-zA-Z0-9 -]{1,48}$/.test(name) &&
      name.trim() === name &&
      [formation, terrain].every(
        (s) => typeof s === "string" && /^[a-z][a-z-]{1,24}$/.test(s),
      ),
  )
  const b = board(terrainStones, atlasStarts)
  assert(b.atlasStarts)
  return {
    ...b,
    name,
    terrain,
    formation,
    geometry: "sha256:" + atlasGeometry(b.atlasStarts, b.terrainStones),
  }
}
export function checkUnique(boards) {
  const seen = released()
  for (const b of boards) {
    assert.deepEqual(b, layout(b))
    const key = shape(b.terrainStones)
    assert(!seen.has(key), "Duplicate or released shape")
    seen.add(key)
  }
}
