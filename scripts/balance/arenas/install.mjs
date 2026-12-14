// Only the pinned, private snapshot reads these records. Give its admission,
// recorder, kernel and public projection the same geometry and expected starts.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { dir, setups } from "./design.mjs"

function patch(path, changes) {
  const file = dir + "/snapshot/" + path
  let text = readFileSync(file, "utf8")
  for (const [before, after] of changes) {
    assert.equal(
      text.split(before).length,
      2,
      "Expected unique anchor " + before,
    )
    text = text.replace(before, after)
  }
  writeFileSync(file, text)
}
const labs = setups.filter((s) => s.key !== "smoke")
const records = labs.map((s) => ({
  ...s.arenaVariant,
  version: "v1",
  status: "active",
  schedulable: true,
  arenaOwnedSetup: {},
  semanticGeometryHash: "sha256:" + s.hash,
}))
const ids = records.map((r) => r.id)
patch("packages/spec/src/arena-catalog-v1-37.ts", [
  ["  arenas: [\n", "  arenas: [\n    ..." + JSON.stringify(records) + ",\n"],
])
const starts = Object.fromEntries(
  labs.map((s) => [s.arenaVariant.id, s.soldiers.map((p) => p.position)]),
)
const helper = `
const starts = ${JSON.stringify(starts)}
export const labRow = (id, side, fallback) => {
  if (!Object.hasOwn(starts,id)) return fallback
  return side === "bottom" ? starts[id].slice(0,8) : starts[id].slice(8)
}
`
patch("packages/spec/src/constants.ts", [
  [
    "export const INITIAL_BOARD_SIZE",
    helper + "export const INITIAL_BOARD_SIZE",
  ],
])
const importHelper = [
  "\n  BOTTOM_STARTING_POSITIONS,\n  ",
  "\n  labRow, BOTTOM_STARTING_POSITIONS,\n  ",
]
const replaceRow = (side, id, suffix) => {
  const name = side.toUpperCase() + "_STARTING_POSITIONS"
  return [name + suffix, `labRow(${id}, "${side}", ${name})` + suffix]
}
const sides = ["bottom", "top"]
patch("packages/spec/src/semantic-integrity.ts", [
  importHelper,
  ...sides.map((side) =>
    replaceRow(side, "state.arenaVariant.id", ".map(positionKey)"),
  ),
  [
    "  const seenTerrain = new Set<string>()",
    `
  const BOTTOM_STARTING_POSITIONS = labRow(arena.id, "bottom", defaultBottom)
  const TOP_STARTING_POSITIONS = labRow(arena.id, "top", defaultTop)
  const seenTerrain = new Set<string>()`,
  ],
  [
    "const collectArenaIssues =",
    `const defaultBottom = BOTTOM_STARTING_POSITIONS
const defaultTop = TOP_STARTING_POSITIONS
const collectArenaIssues =`,
  ],
])
patch("packages/engine/src/kernel/create-initial-state.ts", [
  importHelper,
  ...sides.map((side) => replaceRow(side, "arenaVariant.id", ',\n        "')),
])
patch("apps/web/app/matches/replay-ready.ts", [
  importHelper,
  ...sides.map((side) => replaceRow(side, "arenaVariantId", ".entries()")),
  [
    '  "arena:open-field:v1",',
    '  "arena:open-field:v1", ...' + JSON.stringify(ids) + ",",
  ],
  [
    '["arena:smoke:v1", "arena:standard-cross:v1"]',
    '["arena:smoke:v1", "arena:standard-cross:v1", ...' +
      JSON.stringify(ids) +
      "]",
  ],
])
