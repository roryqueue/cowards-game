import assert from "node:assert/strict"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.ts"
import { presentation } from "../../../apps/web/app/matches/[matchId]/replay/presentation.ts"
import {
  matrix,
  dir,
  setups,
  stemFor,
  checkControls,
  study,
  turns,
  trackPassage,
} from "./design.mjs"
import { game, encode } from "./frames.mjs"
import { pocketEntries } from "./pockets.mjs"
import { openFiles, passage } from "./passage.mjs"
import { verify } from "./verify.mjs"

const chosen = process.argv[2]
const demo = chosen && chosen !== "preview"
const games = []
if (!chosen) checkControls()
if (chosen !== "preview")
  for (const row of matrix) {
    if (demo && row.key !== chosen) continue
    const stem = demo ? dir + "/demo-" + row.key : stemFor(row)
    if (!existsSync(stem + ".ok")) continue
    const { replay, hash } = verify(row, gunzipSync(readFileSync(stem + ".gz")))
    assert.equal(hash, JSON.parse(readFileSync(stem + ".ok")).hash)
    const look = presentation(replay.metadata, false, {
      bottom: row.bottom,
      top: row.top,
    })
    let midline
    if (trackPassage) {
      const { crossed, changes } = passage(replay)
      midline = {
        changes: [[0, openFiles(replay.states[0].board).length], ...changes],
        ...(turns
          ? { pockets: pocketEntries(replay).map((e) => e.sequence) }
          : {}),
        first: [...crossed.values()].map((v) => v.sequence),
      }
    }
    games.push({
      midline,
      ...game(row, replay, study === "flanks"),
      art: [look.bottom.art, look.top.art],
    })
  }
if (demo) assert.equal(games.length, 1, "Run play KEY first")
const openings = setups.map((s) => ({
  key: s.key,
  name: s.arenaVariant.name,
  terrain: s.terrainStones,
  pieces: encode({ ...s, bounds: s.initialBounds }, { setup: s })[1],
}))
const sprites = {}
for (const side of ["Blue", "Orange"])
  for (const art of ["rook", "fox"])
    for (const stone of [true, false])
      sprites[side + art + stone] = pixels({ side, art }, stone)
const data = JSON.stringify({ games, openings, sprites, study })
assert.doesNotMatch(data, /objective|memory|awareness|private|source|unknown/i)
const target = dir + "/" + (chosen || "watch") + ".html"
writeFileSync(
  target,
  readFileSync(new URL("viewer.html", import.meta.url), "utf8").replace(
    /\/\*DATA\*\/\s*null/,
    () => data.replaceAll("<", "\\u003c"),
  ),
)
console.log(target, games.length, "Matches")
