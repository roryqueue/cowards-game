import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { fixture, slug } from "./format.mjs"
import { freezeInput } from "./atlas/pool.mjs"
import { build, read, write } from "./runner.mjs"
import { prepare, Season } from "./season.mjs"

const name = process.argv[2]
assert(slug(name))
const root = resolve(".strategy-lab/championship")
mkdirSync(root, { recursive: true, mode: 0o700 })
const dir = root + "/" + name
const fresh = () => new Season(dir)
const opening = process.argv[3]
  ? 'export default {selectActivations(i){return {activationOrders:i.mySoldiers.filter(s=>s.status==="ACTIVE").slice(0,i.activationCount).map(s=>({soldierId:s.id})),strategyMemory:null}},soldierBrain(i){return {action:i.cycleIndex===0?{type:"MOVE",direction:"UP"}:{type:"TURN_TO_STONE"},soldierMemory:null}}}'
  : 'export default {selectActivations(){return {activationOrders:[],strategyMemory:null}},soldierBrain(){return {action:{type:"TURN_TO_STONE"},soldierMemory:null}}}'
const poolId = process.argv[3]
let input = fixture(2, 2)
if (poolId) {
  assert(slug(poolId))
  const folder = resolve(".strategy-lab/atlas", poolId)
  input = freezeInput(folder, read(folder + "/pool.json"), input)
}
prepare(dir, input)
if (poolId) {
  const { root, commitment } = input.atlas
  write(dir + "/commitment.json", { root, commitment })
}
build(dir)
let season = fresh()
for (let day = 1; day <= 2; day++) {
  season.open()
  for (const team of season.teams) {
    const call = (op, args) => season.author(team, day, op, args)
    const packet = call("start")
    if (day === 1) {
      assert.deepEqual(packet.workspace, {})
      call("workspace", { files: { "draft.ts": opening } })
      call("submit", { source: opening })
      if (team === "team-1") call("practice", { ordinal: 2 })
    } else {
      assert.equal(packet.source, opening)
      assert.equal(packet.workspace["draft.ts"], opening)
      assert.equal(packet.released[0].games.length, 8)
      const matchId = packet.released[0].games[0].matchId
      const replay = call("replay", { matchId })
      assert.equal(replay.events.at(-1).type, "MATCH_ENDED")
      call("review", { observation: "Scripted review of " + matchId })
      if (team === "team-1") {
        const source = readFileSync(
          new URL("../league/example.txt", import.meta.url),
          "utf8",
        )
        const candidate = call("candidate", { source })
        call("select", { id: candidate.id })
      } else call("retain")
    }
    call("notes", {
      notebook: "private fixture notes",
      statement: "Scripted rehearsal",
    })
    call("finish")
  }
  season.freeze()
  const first = season.s.batch.jobs[0]
  season.play(1)
  season = fresh()
  assert.throws(() => season.release())
  season.play()
  const cli = (...args) =>
    execFileSync(process.execPath, [
      "--import",
      "tsx",
      "scripts/championship/cli.mjs",
      name,
      ...args,
    ])
  cli("release")
  cli("release")
  season = fresh()
  assert.equal(read(dir + "/matches/" + first.key + ".json").attempts.length, 1)
  assert.equal(season.s.releases.length, day)
  for (const g of season.latest().games.filter((g) => g.ordinal === 0))
    cli("watch", g.matchId)
  console.log("Released", day, season.latest().table)
}
while (season.latest().decision.next && !season.latest().decision.exhausted) {
  season.tiebreak()
  season.play()
  season.release()
}
execFileSync(process.execPath, [
  "--import",
  "tsx",
  "scripts/championship/cli.mjs",
  name,
  "audit",
])
console.log(dir, season.status())
