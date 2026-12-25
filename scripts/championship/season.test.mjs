import { recovery } from "./batch.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fixture } from "./format.mjs"
import { prepare, Season } from "./season.mjs"

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "championship-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/season"
  const data = fixture(2, 2)
  data.openingMinutes = 25
  prepare(dir, data)
  const results = new Map()
  const backend = {
    now: 1000,
    dispatched: 0,
    fail: false,
    validate: (s) => s !== "invalid",
    execute(dir, row, board) {
      if (results.has(row.key)) return this.evidence(dir, row)
      if (this.fail) throw Error("infrastructure")
      this.dispatched++
      const { matchId, stage, day, bottom, top, first, arena } = row
      const result = {
        matchId,
        stage,
        day,
        bottom,
        top,
        first,
        arena,
        winner: stage === "exhibition" ? bottom : null,
        violations: 1,
        terrain: board.terrain,
        formation: board.formation,
      }
      results.set(row.key, result)
      return result
    },
    evidence(dir, row) {
      assert(results.has(row.key), "Missing evidence")
      return results.get(row.key)
    },
    publicReplay(dir, row) {
      return { matchId: this.evidence(dir, row).matchId }
    },
  }
  const restart = () => new Season(dir, { backend, clock: () => backend.now })
  const s = restart()
  s.open()
  const [a, b] = s.teams
  const lock = () => {
    for (const team of s.teams) {
      s.author(team, 1, "start")
      s.author(team, 1, "submit", { source: "same source" })
      s.author(team, 1, "finish")
    }
    s.freeze()
  }
  return { s, dir, restart, backend, results, lock, a, b }
}
test("fresh sessions, private workspace and candidate history, last valid selection survives expiry", (t) => {
  const { s, a, b, backend, restart, dir } = setup(t)
  const call = (op, args) => s.author(a, 1, op, args)
  const start = call("start")
  assert.deepEqual(start.workspace, {})
  assert.equal(start.deadline - start.started, 1500000)
  assert.equal(restart().author(a, 1, "start").deadline, start.deadline)
  assert.equal(start.source, undefined)
  assert.deepEqual(start.released, [])
  assert(!JSON.stringify(start).includes("Fixture 1"))
  const selected = call("submit", { source: "private A" })
  const candidate = call("candidate", { source: "alternative" })
  call("notes", { notebook: "private notebook", statement: "public statement" })
  call("review", { observation: "private observation" })
  call("workspace", { files: { "draft.ts": "draft" } })
  const count = readdirSync(dir + "/objects").length
  call("workspace", { files: { "draft.ts": "draft" } })
  assert.equal(readdirSync(dir + "/objects").length, count)
  assert.equal(s.current[a].snapshots.length, 1)
  const practice = call("practice", { ordinal: 3 })
  assert.equal(practice.top, a)
  assert.equal(
    call("replay", { matchId: practice.matchId }).matchId,
    practice.matchId,
  )
  s.author(b, 1, "start")
  assert.throws(() => s.author(b, 1, "replay", { matchId: practice.matchId }))
  assert.throws(() => s.author(b, 1, "select", { id: selected.id }))
  assert.throws(() => s.author(b, 1, "source", { id: candidate.id }))
  assert.throws(() => s.observe(a, { secret: "never" }))
  s.observe(a, { inputTokens: 20 })
  s.author(b, 1, "submit", { source: "private B" })
  s.author(b, 1, "finish")
  assert.throws(() => s.author(b, 1, "notes", { notebook: "late" }))
  assert.throws(() => s.freeze())
  call("select", { id: candidate.id })
  assert.throws(() => call("submit", { source: "invalid" }))
  backend.validate = () => {
    backend.now = start.deadline
    return true
  }
  assert.throws(() => call("submit", { source: "slow" }))
  assert.throws(() => call("workspace", { files: {} }))
  assert.equal(s.current[a].selected.id, candidate.id)
  const next = restart()
  next.freeze()
  next.play()
  next.release()
  assert.deepEqual(next.feed(a), next.feed(b))
  assert.doesNotMatch(
    JSON.stringify(next.feed(b)),
    /private |alternative|sourceHash|workspace|reserves/,
  )
  assert.equal(next.feed(a)[0].statements[a], "public statement")
  next.open()
  const packet = next.author(a, 2, "start")
  assert.notEqual(packet.session, start.session)
  assert.equal(packet.source, "alternative")
  assert.equal(packet.deadline - packet.started, 900000)
  assert.deepEqual(packet.workspace, { "draft.ts": "draft" })
  assert.equal(packet.priorReview, "private observation")
  assert.throws(() => next.author(a, 1, "start"))
  next.author(a, 2, "retain")
  next.author(b, 2, "start")
  backend.now = packet.deadline
  next.freeze()
  const audit = next.audit().rounds
  assert.deepEqual(
    audit.map((r) => r.choice),
    ["select", "submit", "retain", "automatic retention"],
  )
  assert(audit[2].retained && audit[3].retained)
  assert.equal(audit[0].practiceVerified, 1)
  assert.deepEqual(
    audit[0].submissions.map((s) => s.status),
    ["valid", "valid", "invalid", "late"],
  )
})
test("missing opening stops play with no invented outcome", (t) => {
  const { s, a, b, backend } = setup(t)
  s.author(a, 1, "start")
  s.author(b, 1, "start")
  s.author(b, 1, "submit", { source: "b" })
  backend.now += 1800000
  assert.throws(() => s.freeze(), /Missing opening/)
  assert.throws(() => s.play())
  s.intervene("abort-missing-opening")
  assert.throws(() => s.open())
  assert.equal(backend.dispatched, 0)
})
test("partial execution, technical failure, duplicate play and publication crash", (t) => {
  const { s, dir, backend, results, restart, lock, a } = setup(t)
  lock()
  const [row] = s.s.batch.jobs
  assert.equal(s.s.batch.jobs[4].bottomRevision.id, row.bottomRevision.id)
  s.play(4)
  assert.equal(backend.dispatched, 4)
  assert.throws(() => s.open())
  assert.throws(() => s.release())
  assert.throws(() => s.feed(a, row.matchId))
  assert.deepEqual(s.feed(a), [])
  backend.fail = true
  assert.throws(() => restart().play(), /infrastructure/)
  assert.equal(backend.dispatched, 4)
  backend.fail = false
  const run = restart()
  run.play()
  run.play()
  assert.equal(backend.dispatched, 8)
  const saved = results.get(row.key)
  results.delete(row.key)
  assert.throws(() => run.release(), /Missing evidence/)
  results.set(row.key, saved)
  const before = readFileSync(dir + "/state.json")
  const first = restart().release()
  // Crash after staging the manifest, before committing the shared cursor.
  writeFileSync(dir + "/state.json", before)
  assert.deepEqual(restart().feed(a), [])
  const released = restart()
  assert.deepEqual(released.release(), first)
  assert.deepEqual(released.release(), first)
  assert.equal(released.s.releases.length, 1)
  assert.equal(released.feed(a, row.matchId).matchId, row.matchId)
  assert(first.table.every((r) => r.points === 4 && r.draws === 4))
  assert.equal(first.games.length, 8)
  assert.equal(backend.dispatched, 8)
  results.delete(row.key)
  assert.throws(() => released.open(), /Missing evidence/)
})
test("reserves use frozen final entries and preserve the shared league points", (t) => {
  const { s, lock } = setup(t)
  lock()
  s.play()
  s.release()
  s.open()
  for (const team of s.teams) {
    s.author(team, 2, "start")
    s.author(team, 2, "finish")
  }
  s.freeze()
  s.play()
  const league = s.release()
  assert(league.decision.next)
  for (let i = 0; i < 2; i++) {
    s.tiebreak()
    assert.equal(s.s.batch.jobs.length, 4)
    assert.equal(s.s.batch.jobs[0].arena, s.config.reserves[i].id)
    assert.equal(recovery(s, () => []).counts.pending, s.s.batch.jobs.length)
    s.play()
    const tie = s.release()
    assert.deepEqual(tie.table, league.table)
    assert.equal(tie.decision.exhausted, i === 1)
  }
  assert.throws(() => s.tiebreak())
  assert.throws(() => s.open())
})
test("modified schedule or incomplete frozen group fails closed", (t) => {
  const { s, lock, restart, dir } = setup(t)
  lock()
  s.s.batch.jobs.pop()
  assert.throws(() => s.play())
  const plan = JSON.parse(readFileSync(dir + "/plan.json"))
  plan.config.days = 10
  writeFileSync(dir + "/plan.json", JSON.stringify(plan))
  assert.throws(() => restart())
})

test("matched evidence excludes changed initiative and rival, counts only observed starts", (t) => {
  const { s, a } = setup(t)
  const call = (op, args) => s.author(a, 1, op, args)
  call("start")
  const first = call("submit", { source: "first" })
  const second = call("candidate", { source: "second" })
  call("practice", { ordinal: 0 })
  call("practice", { ordinal: 1, id: second.id })
  call("practice", { ordinal: 0, id: second.id, opponent: first.id })
  assert.deepEqual(s.audit().rounds[0].matchedPractice, [])
  call("practice", { ordinal: 0, id: second.id })
  const [pair] = s.audit().rounds[0].matchedPractice
  assert.equal(pair.before.revision, first.id)
  assert.equal(pair.after.revision, second.id)
  assert.equal(pair.delta, 0)
})
