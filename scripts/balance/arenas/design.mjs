import { gunzipSync } from "node:zlib"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { digest, identity, schedule } from "../counterplay/schedule.mjs"
import { roster } from "../counterplay/roster.mjs"

export const passages = process.env.ARENA_PASSAGES === "1"
const firstDir = ".strategy-lab/arenas"
export const dir = passages ? ".strategy-lab/passages" : firstDir
export const snapshot = "../../../" + dir + "/snapshot/"
export const stemFor = (row) => (row.reused ? firstDir : dir) + "/" + row.key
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
const baseline = [
  setup("smoke", "Smoke", rows, []),
  setup("gates", "The Gates", rows, gates),
  setup("wings", "The Wings", wings, []),
  setup("both", "Gates + Wings", wings, gates),
]
// Keep the formation and stone count fixed. Remove either the inner or
// the outer columns of the original blocks. Controls retain their exact IDs.
export const setups = passages
  ? [
      baseline[2],
      baseline[3],
      setup(
        "center",
        "Wide Center",
        wings,
        gates.filter((p) => p.x === 3 || p.x === 8),
      ),
      setup(
        "flanks",
        "Wide Flanks",
        wings,
        gates.filter((p) => p.x === 4 || p.x === 7),
      ),
    ]
  : baseline
export const groups = controls.map((control) =>
  setups.map((setup) => {
    const group = [control.a, control.b, control.slot.ordinal].join("-")
    const row = {
      ...control,
      group,
      key: group + "-" + setup.key,
      setup,
      reused: passages && baseline.includes(setup),
      arena: setup.key === "smoke" ? "smoke" : setup.arenaVariant.id,
      arenaVariant: setup.arenaVariant,
    }
    return { ...row, match: identity(row, original.hashes) }
  }),
)
export const matrix = groups.flat()

// Bind reused results to the committed roster, complete Match identity and
// uncompressed recording. Never write into a previous study's directory.
export function checkControls() {
  if (!passages) return
  const manifest = JSON.parse(readFileSync(".planning/v2.2-manifest.json"))
  assert.deepEqual(manifest.hashes, original.hashes[orders])
  assert.equal(manifest.orders, orders)
  assert.equal(manifest.visibility, "stone-cover-v1")
  const reused = matrix.filter((row) => row.reused)
  assert.equal(reused.length, 48)
  for (const row of reused) {
    const file = stemFor(row)
    const reservation = JSON.parse(readFileSync(file + ".json"))
    const receipt = JSON.parse(readFileSync(file + ".ok"))
    assert.deepEqual(reservation.match, row.match)
    assert.equal(reservation.setupHash, row.setup.hash)
    assert.equal(manifest.setupHashes[row.setup.key], row.setup.hash)
    const [key, matchId, status, , violations, hash] = manifest.attempts.find(
      (a) => a[0] === row.key,
    )
    assert.deepEqual(
      [key, matchId, status, violations, hash],
      [row.key, row.match.matchId, "ok", 0, receipt.hash],
    )
    assert.equal(digest(gunzipSync(readFileSync(file + ".gz"))), hash)
  }
}
