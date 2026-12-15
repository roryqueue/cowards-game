import assert from "node:assert/strict"
import { test } from "node:test"
import {
  cpSync,
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { hash, counterLimit } from "./design.mjs"
import { counterRows, loadCounter } from "./counter.mjs"
import { defenseLabels, defenseSources, archiveHash } from "./defense.mjs"
import {
  defenseComparison,
  inspectDefense,
  firstDifference,
  exchanges,
  sameOpening,
  pushes,
} from "./defense-score.mjs"
import { interventions } from "./counter-score.mjs"
import { results, repeats } from "./results.mjs"
import { run } from "./run.mjs"

const entries = Object.fromEntries(
  Object.keys(defenseLabels).map((id) => [id, { sha: hash(id) }]),
)
const rows = counterRows(entries, true)
const checks = ["identical", "identical"]

test("only the timing flag differs between a defender’s two private copies", () => {
  const generated = defenseSources({
    a1: "export default {x:1}",
    a2: "export default {x:2}",
  })
  for (const i of [1, 2]) {
    const source = generated["brace" + i]
    assert(source.startsWith("const original = {x:" + i + "}"))
    assert.equal(
      source.replace("const early = false", "const early = true"),
      generated["early" + i],
    )
  }
  assert.equal(rows.length, 24)
  assert.equal(new Set(rows.map((r) => r.match.matchId)).size, 24)
  for (const [i, r] of rows.entries()) {
    const base = rows[i % 8]
    assert.equal(r.b, "contest")
    assert.deepEqual(r.slot, base.slot)
    assert.deepEqual(r.arenaVariant, base.arenaVariant)
    const seat =
      r.bottom === r.b ? "bottomStrategyRevisionId" : "topStrategyRevisionId"
    assert.equal(r.match[seat], base.match[seat])
  }
})
test("count outward Pushes including falls, and count a central Backstab victim once", () => {
  const soldier = (id, x, y, status = "ACTIVE") => ({
    id,
    position: x === null ? null : { x, y },
    status,
    ownerPlayerId: "player:duel:" + id,
  })
  const start = soldier("a", 5, 5),
    other = soldier("b", 5, 6)
  const board = (a, b) => ({ board: { soldiers: [a, b] } })
  const before = board(start, other),
    out = board(soldier("a", null, null, "FALLEN"), other)
  const push = {
    type: "PUSH_RESOLVED",
    payload: { soldierId: "b", targetSoldierId: "a", pushedOffBoard: true },
  }
  const stab = {
    type: "BACKSTAB_RESOLVED",
    payload: { pairs: [{ victimId: "a" }, { victimId: "a" }] },
  }
  const answer = {
    type: "PUSH_RESOLVED",
    payload: { soldierId: "a", targetSoldierId: "b" },
  }
  const events = [
    {},
    push,
    {},
    { ...push, payload: { ...push.payload, pushedOffBoard: false } },
    stab,
    {},
    answer,
    { type: "MOVE_ADVANCED", payload: { soldierId: "a" } },
  ].map((e, sequence) => ({ ...e, sequence, context: { phaseNumber: 1 } }))
  const states = [
    before,
    out,
    board(start, soldier("b", 4, 5)),
    board(soldier("a", 6, 5), soldier("b", 5, 5)),
    board(soldier("a", 6, 5, "STONE"), soldier("b", 5, 5)),
    before,
    board(start, soldier("b", 5, 7)),
  ]
  const trace = exchanges({ states, projection: { events } })
  assert.equal(trace.counter, 7)
  assert.deepEqual(
    trace.internal.map((h) => h.event),
    [3],
  )
  assert.deepEqual(
    trace.hits.map((h) => [h.kind, h.event]),
    [
      ["Push", 1],
      ["Backstab", 4],
    ],
  )
})
const sample = () =>
  rows.map((r, i) => ({
    ...r,
    status: "ok",
    result: i < 8 ? "D" : "W",
    trace: {
      counter: 2,
      hits: i < 8 ? [{ kind: "Push" }, { kind: "Push" }] : [],
    },
    view: { frames: [[0], [2], [3, i]] },
  }))

test("require identical public prefixes, and complete recordings if there is no trigger", () => {
  const games = sample(),
    original = games[0],
    brace = games[8]
  assert(sameOpening(original, brace))
  assert.equal(firstDifference(original, brace), 2)
  original.trace.counter = brace.trace.counter = null
  assert(!sameOpening(original, brace))
  brace.view.frames = structuredClone(original.view.frames)
  assert(sameOpening(original, brace))
  assert.equal(firstDifference(original, brace), null)
})
test("a defender must improve points and reduce repeated attacks on matching starts", () => {
  const games = sample()
  const pass = defenseComparison(games.toReversed(), checks)
  assert(pass.complete)
  assert.deepEqual(pass.changes[0][0], {
    better: 4,
    same: 0,
    worse: 0,
    delta: 2,
    prevented: 4,
    added: 0,
    improved: true,
  })
  for (const r of games.slice(8, 12)) r.result = "D"
  assert(!defenseComparison(games, checks).changes[0][0].improved)
  for (const r of games.slice(0, 4)) r.trace.hits = []
  games[8].trace.hits = [{ kind: "Push" }, { kind: "Push" }]
  assert.equal(defenseComparison(games, checks).changes[0][0].added, 1)
  assert.equal(defenseComparison(games, ["missing", "identical"]).changes, null)
  assert.equal(defenseComparison(games.slice(1), checks).changes, null)
  assert.equal(defenseComparison(games, checks, true).changes, null)
  for (const change of [
    { status: "player violation" },
    { slot: { ...games[8].slot, seed: "other" } },
    { view: { frames: [[0], [2, "change"]] } },
  ]) {
    const copy = structuredClone(games)
    Object.assign(copy[8], change)
    assert.equal(defenseComparison(copy, checks).changes, null)
  }
})
test(
  "reconstruct the frozen comparison, verify first changes, refuse substitutions and resume without play",
  { skip: !process.env.DEFENSE_AUDIT },
  (t) => {
    const name = process.env.DEFENSE_AUDIT
    assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
    const src = ".strategy-lab/exhibition/" + name
    const dir = mkdtempSync(tmpdir() + "/defense-audit-")
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const path of ["private", "raw", "counter.json", "state.json"])
      cpSync(src + "/" + path, dir + "/" + path, { recursive: true })
    const s = loadCounter(dir)
    assert(s.defense && s.elapsed <= counterLimit)
    assert.equal(Object.keys(s.attempts).length, 26)
    const evidence = results(dir, s, "counter", (replay, view) => {
      const trace = inspectDefense(replay, view)
      assert.deepEqual(
        trace.hits.filter((h) => h.kind === "Push"),
        interventions(replay).filter((h) => h.kind === "Push"),
      )
      return trace
    })
    const { sets, complete } = defenseComparison(evidence, repeats(dir, s))
    assert(complete)
    assert.equal(new Set(evidence.map((r) => r.view.key)).size, 24)
    assert.equal(
      sets[0].flatMap((g) => g.starts).filter((r) => pushes(r).length >= 2)
        .length,
      6,
    )
    for (const pair of sets.slice(1))
      for (const [i, g] of pair.entries())
        for (const [j, r] of g.starts.entries()) {
          const base = sets[0][i].starts[j]
          const k = firstDifference(base, r)
          if (k === null) continue
          const a = base.view.frames[k],
            b = r.view.frames[k]
          assert.match(a[1], /turns|keeps facing/)
          assert.match(b[1], /turns|keeps facing/)
          assert.equal(a[7], b[7])
          const changed = a[6].flatMap((v, h) => (v === b[6][h] ? [] : [h]))
          assert.deepEqual(changed, [a[7]])
          const cell = Math.floor(a[6][a[7]] / 5)
          assert.equal(cell, Math.floor(b[6][b[7]] / 5))
          assert([65, 66, 77, 78].includes(cell))
        }
    s.elapsed = counterLimit
    const copy = structuredClone(s)
    run(dir, s, "counter")
    assert.deepEqual(s, copy)
    const base = JSON.parse(readFileSync(dir + "/counter.json"))
    assert.equal(base.source, archiveHash)
    base.rows[9].slot.seed = "changed"
    writeFileSync(dir + "/counter.json", JSON.stringify(base))
    assert.throws(() => loadCounter(dir, false), /manifest/)
  },
)
