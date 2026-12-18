// Replay the released, disposable jobs in the same isolated author image.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { resolve } from "node:path"
import process from "node:process"
import { slug } from "../format.mjs"
import { Season } from "../season.mjs"
import { publicReplay, read } from "../runner.mjs"
import { Workspace, imageId } from "../authors/workspace.mjs"
import { verifyOpening } from "./commit.mjs"
const name = process.argv[2]
assert(slug(name))
const dir = resolve(".strategy-lab/championship", name)
const season = new Season(dir)
assert(season.config.rehearsal && season.config.atlas)
const { commitment, root } = read(dir + "/commitment.json")
const run = `import {simulate} from "/game/sdk.mjs"
import a from "./a.ts"
import b from "./b.ts"
import {readFileSync,readdirSync} from "node:fs"
import assert from "node:assert/strict"
assert(!readdirSync("/game").some(f=>/pool|generate|commit|rehearsal/.test(f)))
const {slot,events,opening,outcome}=simulate(a,b,JSON.parse(readFileSync(0,"utf8")))
console.log(JSON.stringify({slot,outcome,starts:opening.soldiers.map(s=>s.position),types:events.map(e=>e.type),actions:events.filter(e=>e.type==="ACTION_EMITTED").map(e=>[e.payload.soldierId,e.payload.action])}))`
let count = 0,
  total = 0
for (const ref of season.s.releases.slice(0, 2)) {
  const proof = season.releaseData(ref).opening
  verifyOpening(root, commitment, proof)
  const jobs = ref.jobs.filter((r) => r.stage === "league")
  assert.equal(jobs.length, 4)
  const first = jobs.find((r) => r.ordinal === 0)
  const space = new Workspace(randomUUID(), await imageId())
  try {
    await space.ready({
      "study.mts": run,
      "a.ts": season.load(first.bottomRevision.sourceHash),
      "b.ts": season.load(first.topRevision.sourceHash),
    })
    space.arm(Date.now() + 180000)
    for (const row of jobs) {
      const { board } = proof
      assert.equal(board.id, row.arena)
      const { stdout } = await space.exec(
        ["node", "study.mts"],
        JSON.stringify({
          ordinal: row.ordinal,
          starts: board.atlasStarts,
          stones: board.terrainStones,
        }),
      )
      const sim = JSON.parse(stdout)
      const { events } = publicReplay(dir, row)
      assert.deepEqual(sim.starts, board.atlasStarts)
      assert.equal(sim.slot.seed, row.seed)
      assert.deepEqual(
        sim.types,
        events.map((e) => e.type),
      )
      assert.deepEqual(
        sim.actions,
        events
          .filter((e) => e.type === "ACTION_EMITTED")
          .map((e) => [e.payload.soldierId, e.payload.action]),
      )
      assert.deepEqual(sim.outcome, events.at(-1).payload)
      total += events.length
      count++
    }
  } finally {
    await space.stop()
  }
}
assert.equal(count, 8)
console.log(
  "Author image matched",
  count,
  "released starts and",
  total,
  "events",
)
