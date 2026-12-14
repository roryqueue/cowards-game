import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { digest, identity, schedule } from "../counterplay/schedule.mjs"
import { roster } from "../counterplay/roster.mjs"

export const dir = ".strategy-lab/arenas"
export const original = JSON.parse(
  readFileSync(".planning/v1.43-manifest.json"),
)
export const orders = "structured-v1"
export const sources = roster(orders)
assert.deepEqual(
  Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, digest(v)])),
  original.hashes[orders],
)

const gates = [5, 6].flatMap((y) => [3, 4, 7, 8].map((x) => ({ x, y })))
const wings = [0, 1, 2, 3, 8, 9, 10, 11]
const rows = [2, 3, 4, 5, 6, 7, 8, 9]
const controls = schedule(undefined, ["E"]).filter((r) => r.arena === "smoke")
function setup(key, name, columns, terrainStones) {
  const initialBounds = controls[0].arenaVariant.initialBounds
  const soldiers = ["bottom", "top"].flatMap((side) =>
    columns.map((x, i) => ({
      id: side + "-soldier-" + (i + 1),
      position: { x, y: side === "bottom" ? 11 : 0 },
      facing: side === "bottom" ? "UP" : "DOWN",
      status: "ACTIVE",
    })),
  )
  const geometry = {
    version: "arena-study-v2.2-v1",
    initialBounds,
    terrainStones,
    soldiers,
  }
  const hash = digest(JSON.stringify(geometry))
  const id =
    key === "smoke"
      ? controls[0].arenaVariant.id
      : "arena:lab-" + key + "-" + hash + ":v1"
  return {
    key,
    ...geometry,
    hash,
    arenaVariant: { id, name, initialBounds, terrainStones },
  }
}
export const setups = [
  setup("smoke", "Smoke", rows, []),
  setup("gates", "The Gates", rows, gates),
  setup("wings", "The Wings", wings, []),
  setup("both", "Gates + Wings", wings, gates),
]
export const groups = controls.map((control) =>
  setups.map((setup) => {
    const group = [control.a, control.b, control.slot.ordinal].join("-")
    const row = {
      ...control,
      group,
      key: group + "-" + setup.key,
      setup,
      arena: setup.key === "smoke" ? "smoke" : setup.arenaVariant.id,
      arenaVariant: setup.arenaVariant,
    }
    return { ...row, match: identity(row, original.hashes) }
  }),
)
export const matrix = groups.flat()
