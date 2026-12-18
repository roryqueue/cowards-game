import { scripted } from "./double.mjs"
import console from "node:console"
import assert from "node:assert/strict"
import { split, compare } from "./comparison.mjs"
import { mkdirSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { fixture, slug, digest, points } from "../format.mjs"
import { build, write, publicReplay } from "../runner.mjs"
import { prepare, Season } from "../season.mjs"
import { wave } from "./loop.mjs"

const stone =
  'export default {selectActivations(){return {activationOrders:[],strategyMemory:null}},soldierBrain(){return {action:{type:"TURN_TO_STONE"},soldierMemory:null}}}'
const changed = stone
  .replace("soldierBrain()", "soldierBrain(i)")
  .replace(
    '{type:"TURN_TO_STONE"}',
    'i.cycleIndex?{type:"TURN_TO_STONE"}:{type:"MOVE",direction:"UP"}',
  )
const shell = (command) => ({ tool: "shell", args: { command } })
const submit = (source) => [
  shell("cat > draft.ts <<'END'\n" + source + "\nEND"),
  { tool: "submit", args: { file: "draft.ts" } },
]
const finish = { tool: "finish" }
const name = process.argv[2]
assert(slug(name) && name.length <= 29)
process.umask(0o077)
const root = resolve(".strategy-lab/championship")
mkdirSync(root, { recursive: true })
const base = root + "/" + name
const config = fixture(2, 2)
const plan = {
  fixture: true,
  days: 2,
  policy: "A",
  calls: 32,
  qualification: 1,
  identity: 1,
  cup: 3,
  computeUsd: 1,
  contingencyUsd: 5,
  entries: config.teams.map(({ model }, i) => ({
    model,
    transport: i ? "ollama" : "responses",
    digest: "fixture",
  })),
}
prepare(base, config)
build(base)
let s = new Season(base)
const [a, b] = s.teams
s.open()
const trace = `import {simulate} from "/game/sdk.mjs"
import a from "./draft.ts"
import b from "/game/control.ts"
let r=simulate(a,b,{ordinal:2})
console.log(JSON.stringify({outcome:r.outcome,slot:r.slot,events:r.events.map(e=>e.type),actions:r.events.filter(e=>e.type==="ACTION_EMITTED").map(e=>[e.payload.soldierId,e.payload.action.type,e.payload.action.direction])}))`
let dev
const scripts = {
  [a]: scripted(
    [
      ...submit(stone),
      { tool: "practice", args: { ordinal: 2 } },
      shell(
        "cat > study.mts <<'END'\n" +
          trace +
          "\nEND\nnode study.mts > /tmp/dev.json; gzip -c /tmp/dev.json | base64 | tr -d '\\n'",
      ),
      { tool: "wait" },
      finish,
    ],
    ({ feedback }, i) => {
      if (i === 4) {
        assert.equal(feedback.code, 0)
        dev = feedback.stdout
      }
      if (i === 5) assert(feedback.verified)
    },
  ),
  [b]: scripted([...submit(stone), shell("echo private > b.txt"), finish]),
}
console.log("Starting concurrent authors")
await wave(s, plan, { width: 2, doubles: scripts })
assert(
  s.current[a].started < s.current[b].locked &&
    s.current[b].started < s.current[a].locked,
)
assert(!s.load(s.current[a].workspace).includes("b.txt"))
const { gunzipSync } = await import("node:zlib")
const { Buffer } = await import("node:buffer")
const sim = JSON.parse(gunzipSync(Buffer.from(dev, "base64")))
const practice = s.current[a].practice[0]
const replay = publicReplay(base, practice.row)
assert.deepEqual(sim.outcome, replay.events.at(-1).payload)
assert.equal(sim.slot.seed, practice.row.seed)
const types = replay.events.map((e) => e.type)
assert.deepEqual(sim.events, types)
assert.deepEqual(
  sim.actions,
  replay.events
    .filter((e) => e.type === "ACTION_EMITTED")
    .map((e) => [
      e.payload.soldierId,
      e.payload.action.type,
      e.payload.action.direction ?? null,
    ]),
)
console.log("SDK parity", types.length, sim.outcome)
s.freeze()
s.play()
const release = s.release()
write(base + "/audit.json", s.audit())
console.log("Opening released", release.table)
const matchId = release.games.find((g) => g.stage === "league").matchId
split(s)
const rows = []
for (const policy of ["A", "C"]) {
  const dir = base + "-" + policy.toLowerCase()
  s = new Season(dir)
  const steps = [
    shell("test -f draft.ts && test ! -e b.txt && cat draft.ts"),
    { tool: "feed", args: { day: 1 } },
    { tool: "replay", args: { matchId } },
    ...submit(changed),
    {
      tool: "practice",
      args: {
        ordinal: 2,
        ...(policy === "C" ? { rival: { team: b, matchId } } : {}),
      },
    },
    shell("python -c 'import numpy; print(numpy.arange(4).sum())'"),
    { tool: "wait" },
    finish,
  ]
  console.log("Staggered branch", policy)
  const observed = []
  const result = await wave(
    s,
    { ...plan, policy },
    {
      width: 1,
      doubles: {
        [a]: scripted(steps, ({ feedback }, i) => {
          if (i === 1) assert.equal(feedback.stdout.trim(), stone)
          if (i === 2 || i === 3) observed.push(digest(feedback.text))
          if (i === 7) assert.equal(feedback.stdout.trim(), "6")
          if (i === 8) assert(feedback.verified)
        }),
        [b]: scripted(
          [shell("cat b.txt"), { tool: "retain" }, finish],
          ({ feedback }, i) => {
            if (i === 1) assert.equal(feedback.stdout, "private\n")
          },
        ),
      },
    },
  )
  const t = s.current[a],
    other = s.current[b]
  assert(t.locked <= other.started)
  assert.equal(t.deadline - t.started, 900000)
  assert.equal(other.deadline - other.started, 900000)
  assert.equal(t.launches[0].snapshot, other.launches[0].snapshot)
  const p = t.practice[0]
  assert.equal(p.status, "verified")
  if (policy === "C") assert.deepEqual(p.row.bottomRevision, other.incumbent)
  s.freeze()
  s.play()
  const fresh = s.release()
  write(dir + "/audit.json", s.audit())
  const row = {
    policy,
    snapshot: result.snapshot,
    observed,
    elapsedMs: t.locked - t.started,
    workerMs: p.ended - p.started,
    calls: t.usage.length,
    practiceCount: t.practice.length,
    practicePoints: points(p.result.winner, a),
    fresh: fresh.games.map((g) => points(g.winner, a)),
    queueMs: other.launches[0].queueMs,
  }
  rows.push(row)
  console.log(row)
  write(base + "/comparison.json", rows)
}
assert.equal(rows[0].snapshot, rows[1].snapshot)
assert.deepEqual(rows[0].observed, rows[1].observed)
assert.deepEqual(rows[0].fresh, rows[1].fresh)

const [armA, armC] = compare(base)
assert.equal(armA.familiarTrace, armC.familiarTrace)
assert.deepEqual(armA.freshTraces, armC.freshTraces)
console.log("Matched familiar and fresh traces", armA.familiar, armA.fresh)
