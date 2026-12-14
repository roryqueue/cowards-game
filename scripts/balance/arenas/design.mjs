import { gunzipSync } from "node:zlib"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { digest, identity, schedule } from "../counterplay/schedule.mjs"
import { roster } from "../counterplay/roster.mjs"

export const study =
  process.env.ARENA_STUDY ??
  (process.env.ARENA_PASSAGES === "1" ? "passages" : "arenas")
assert(
  ["arenas", "passages", "flanks", "wall", "turns"].includes(study),
  "Unknown arena study",
)
export const followup = study !== "arenas"
export const dir = ".strategy-lab/" + study
export const snapshot = "../../../" + dir + "/snapshot/"
export const stemFor = (row) =>
  (row.reused ? ".strategy-lab/" + row.reused : dir) + "/" + row.key
export const original = JSON.parse(
  readFileSync(".planning/v1.43-manifest.json"),
)
export const orders = "structured-v1"
export const sources = roster(orders)
assert.deepEqual(
  Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, digest(v)])),
  original.hashes[orders],
)

export const turns = study === "turns"
export const trackPassage = turns || study === "wall"
export const hashes = { ...original.hashes[orders] }
if (turns) {
  sources.latch = readFileSync(new URL("./latch.ts", import.meta.url), "utf8")
  hashes.latch =
    "23b41887796e8807197165b4980c5825bf710437f2b6c5653f7041839391fe95"
  assert.equal(digest(sources.latch), hashes.latch)
}

const gates = [5, 6].flatMap((y) => [3, 4, 7, 8].map((x) => ({ x, y })))
const wings = [0, 1, 2, 3, 8, 9, 10, 11]
const rows = [2, 3, 4, 5, 6, 7, 8, 9]
const controls = schedule(undefined, ["E"]).filter((r) => r.arena === "smoke")
if (turns) {
  const challengers = schedule(
    ["latch-haven", "latch-scout", "latch-local", "latch-pincer"],
    ["E"],
  ).filter((r) => r.arena === "smoke")
  // Pilot the new entrant on both maps. Complete the old field separately.
  controls.unshift(challengers.shift())
  controls.push(...challengers)
}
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
// Vary only the rows of the four posts. The original Wide Flanks must
// retain its geometry hash, seat assignment and Match ID across studies.
const posts = (key, name, y) =>
  setup(
    key,
    name,
    wings,
    [y, 11 - y].flatMap((row) => [4, 7].map((x) => ({ x, y: row }))),
  )
const flanks = posts("flanks", "Wide Flanks", 5)
// Two middle rows keep both seats equally far from the single passage.
// Filling through the outer edges prevents bypasses as the board contracts.
const wall = (key, name, width) => {
  const first = (12 - width) / 2
  const columns = Array.from({ length: 12 }, (_, x) => x).filter(
    (x) => x < first || x >= first + width,
  )
  return setup(
    key,
    name,
    wings,
    [5, 6].flatMap((y) => columns.map((x) => ({ x, y }))),
  )
}
const four = wall("gap4", "Four-wide wall", 4)
const layouts = {
  turns: [
    four,
    setup(
      "pockets",
      "Turning Pockets",
      wings,
      four.terrainStones.filter(
        ({ x, y }) => !((x === 3 && y === 5) || (x === 8 && y === 6)),
      ),
    ),
  ],
  wall: [baseline[2], flanks, wall("gap2", "Two-wide wall", 2), four],
  arenas: baseline,
  passages: [
    baseline[2],
    baseline[3],
    setup(
      "center",
      "Wide Center",
      wings,
      gates.filter((p) => p.x === 3 || p.x === 8),
    ),
    flanks,
  ],
  flanks: [
    baseline[2],
    flanks,
    posts("split", "Split Posts", 4),
    posts("deep", "Deep Posts", 3),
  ],
}
export const setups = layouts[study]
const controlsFrom = {
  turns: { gap4: "wall" },
  arenas: {},
  passages: { wings: "arenas", both: "arenas" },
  flanks: { wings: "arenas", flanks: "passages" },
  wall: { wings: "arenas", flanks: "passages" },
}[study]
export const groups = controls.map((control) =>
  setups.map((setup) => {
    const group = [control.a, control.b, control.slot.ordinal].join("-")
    const row = {
      ...control,
      group,
      key: group + "-" + setup.key,
      setup,
      reused: control.a === "latch" ? undefined : controlsFrom[setup.key],
      arena: setup.key === "smoke" ? "smoke" : setup.arenaVariant.id,
      arenaVariant: setup.arenaVariant,
    }
    return { ...row, match: identity(row, { [orders]: hashes }) }
  }),
)
export const matrix = groups.flat()

// Bind reused results to the committed roster, complete Match identity and
// uncompressed recording. Never write into a previous study's directory.
export function checkControls() {
  if (!followup) return
  const manifest = JSON.parse(
    readFileSync(
      turns
        ? ".planning/v2.2-wall.json"
        : controlsFrom.flanks
          ? ".planning/v2.2-passages.json"
          : ".planning/v2.2-manifest.json",
    ),
  )
  assert.deepEqual(manifest.hashes, original.hashes[orders])
  assert.equal(manifest.orders, orders)
  assert.equal(manifest.visibility, "stone-cover-v1")
  const reused = matrix.filter((row) => row.reused)
  assert.equal(reused.length, turns ? 24 : 48)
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
