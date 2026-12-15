import assert from "node:assert/strict"
import { test } from "node:test"
import {
  readFileSync,
  cpSync,
  rmSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { hash, counterLimit, limit, stageLimit } from "./design.mjs"
import { counterRows, labels, loadCounter, probes } from "./counter.mjs"
import { comparison, inspectCounter, interventions } from "./counter-score.mjs"
import { results, repeats } from "./results.mjs"
import { run } from "./run.mjs"
const entries = Object.fromEntries(
  Object.keys(labels).map((id) => [id, { sha: hash(id) }]),
)
const rows = counterRows(entries)
const valid = () =>
  rows.map((r) => ({
    ...r,
    status: "ok",
    result: r.b === "contest" ? "D" : "W",
    trace: { opening: r.group.slice(-1) },
  }))
const checks = ["identical", "identical"]
test("only one flag changes the two fresh starts and Late dispatches to the same controller", () => {
  const sources = probes({ b1: "export default {}", b2: "export default {}" })
  assert.equal(
    sources.race.replace("contestCenter = false", "contestCenter = true"),
    sources.contest,
  )
  assert(
    sources.late1.includes(
      sources.contest.replace("export default", "const contestPolicy ="),
    ),
  )
  assert.match(sources.late2, /phaseNumber <= 2/)
  assert.equal(stageLimit("counter"), 1800000)
  assert.equal(stageLimit("calibration"), limit)
})
test("32 unique starts keep every defender and slot fixed for all four challengers", () => {
  assert.equal(new Set(rows.map((r) => r.match.matchId)).size, 32)
  for (const a of ["a1", "a2"])
    for (let ordinal = 0; ordinal < 4; ordinal++) {
      const group = rows.filter((r) => r.a === a && r.slot.ordinal === ordinal)
      assert.equal(new Set(group.map((r) => r.b)).size, 4)
      for (const r of group) {
        assert.deepEqual(r.slot, group[0].slot)
        assert.deepEqual(r.arenaVariant, group[0].arenaVariant)
        assert.equal(r.arm, "E")
        assert(
          r.match[
            r.bottom === a
              ? "bottomStrategyRevisionId"
              : "topStrategyRevisionId"
          ].endsWith(entries[a].sha),
        )
      }
    }
  assert.throws(
    () => counterRows({ ...entries, race: entries.contest }),
    /Duplicate|strictly equal/,
  )
})
test("score for the challenger and withhold partial, mismatched or invalid comparisons", () => {
  const sample = valid().reverse()
  const study = comparison(sample, checks)
  assert(study.complete)
  assert.deepEqual(study.contest[0], { better: 4, same: 0, worse: 0, delta: 2 })
  assert.equal(study.sets[0][0].tally.losses, 4)
  assert(!comparison(sample.slice(1), checks).complete)
  assert(!comparison(sample, ["identical", "missing"]).complete)
  assert(!comparison(sample, checks, true).complete)
  const shifted = structuredClone(sample)
  shifted.find((r) => r.b === "contest").slot.seed = "different"
  assert.equal(comparison(shifted, checks).contest[1], null)
  sample[0].trace.opening = "different"
  assert.equal(comparison(sample, checks).late[1], null)
  sample.find((r) => r.b === "contest" && r.a === "a1").status =
    "player violation"
  assert.equal(comparison(sample, checks).contest[0], null)
})
test("credit only outside Backstabs and successful outward Pushes of central defenders", () => {
  const soldier = (id, x, y) => ({
    id,
    position: { x, y },
    ownerPlayerId: "player:duel:" + id,
    status: "ACTIVE",
  })
  const before = {
    board: { soldiers: [soldier("a", 5, 5), soldier("b", 5, 4)] },
  }
  const inside = {
    board: { soldiers: [soldier("a", 5, 5), soldier("b", 5, 6)] },
  }
  const after = {
    board: { soldiers: [soldier("a", 5, 4), soldier("b", 5, 6)] },
  }
  const push = {
    type: "PUSH_RESOLVED",
    payload: { soldierId: "b", targetSoldierId: "a" },
  }
  const stab = {
    type: "BACKSTAB_RESOLVED",
    payload: {
      pairs: [
        { attackerId: "b", victimId: "a" },
        { attackerId: "a", victimId: "b" },
      ],
    },
  }
  const events = [{}, stab, stab, push, push, stab].map((e, sequence) => ({
    ...e,
    sequence,
    context: { phaseNumber: 1 },
  }))
  const hits = interventions({
    projection: { events },
    states: [before, inside, inside, inside, after, after],
  })
  assert.deepEqual(
    hits.map((h) => [h.event, h.kind]),
    [
      [1, "Backstab"],
      [4, "Push"],
    ],
  )
})
test(
  "rebuild the saved test, check Late openings, avoid launches on resume and reject tampering",
  { skip: !process.env.COUNTER_AUDIT },
  (t) => {
    const name = process.env.COUNTER_AUDIT
    assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
    const src = ".strategy-lab/exhibition/" + name
    const dir = mkdtempSync(tmpdir() + "/counter-audit-")
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const path of ["private", "raw", "counter.json", "state.json"])
      cpSync(src + "/" + path, dir + "/" + path, { recursive: true })
    const state = loadCounter(dir),
      evidence = results(dir, state, "counter", inspectCounter)
    assert.equal(Object.keys(state.attempts).length, 34)
    assert(state.elapsed <= counterLimit)
    assert(comparison(evidence, repeats(dir, state)).complete)
    assert.equal(new Set(evidence.map((r) => r.view.key)).size, 32)
    for (const r of evidence) {
      const challenger = r.bottom === r.b ? 0 : 1
      assert.equal(
        r.rival.losses.contraction,
        r.trace.cuts.reduce((n, c) => n + c.lost[challenger], 0),
      )
    }
    state.elapsed = counterLimit
    const copy = structuredClone(state)
    run(dir, state, "counter")
    assert.deepEqual(state, copy)
    rmSync(dir + "/raw/repeat-" + state.repeats[0] + ".gz")
    assert(!comparison(evidence, repeats(dir, state)).complete)
    const path = dir + "/counter.json",
      original = readFileSync(path),
      base = JSON.parse(original)
    base.rows[8].slot.ordinal = 3
    writeFileSync(path, JSON.stringify(base))
    assert.throws(() => loadCounter(dir, false), /manifest/)
    writeFileSync(path, original)
    writeFileSync(dir + "/private/contest/counter.ts", "changed")
    assert.throws(() => loadCounter(dir, false), /Changed Strategy/)
  },
)
