import assert from "node:assert/strict"
import { test } from "node:test"
import {
  mkdtempSync,
  rmSync,
  cpSync,
  writeFileSync,
  readFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  calibrationRows,
  loadCalibration,
  names,
  opponents,
  probes,
} from "./calibration.mjs"
import { evaluate } from "./calibration-score.mjs"
import { condition, results, repeats } from "./results.mjs"
import { hash, limit } from "./design.mjs"
import { run } from "./run.mjs"
import { sourcePath } from "./session.mjs"

const entries = Object.fromEntries(
  Object.keys(names).map((s) => [s, { sha: hash(s) }]),
)
const schedule = calibrationRows(entries)
const ok = ["identical", "identical"]
function sample(change = {}) {
  const patterns = {
    cautious: "WWWW",
    pincer: "WWLW",
    a1: "WWLL",
    b1: "LLWW",
    a2: "WWLL",
    b2: "LLWW",
    ...change,
  }
  return schedule.map((r) => ({
    ...r,
    status: "ok",
    result: patterns[r.b][r.slot.ordinal],
  }))
}
test("eight archived controls and 40 new starts use the same full side and initiative matrices", () => {
  assert.equal(schedule.length, 48)
  assert.equal(new Set(schedule.map((r) => r.match.matchId)).size, 48)
  assert.equal(schedule.filter((r) => r.b === "cautious").length, 8)
  assert.deepEqual(schedule, calibrationRows(entries))
  for (const a of probes)
    for (const b of opponents) {
      const group = schedule.filter((r) => r.a === a && r.b === b)
      assert.equal(new Set(group.map(condition)).size, 4)
      assert.deepEqual(
        group.map((r) => r.match.seed),
        schedule.slice(0, 4).map((r) => r.match.seed),
      )
      assert(
        group.every(
          (r) =>
            r.arena === "smoke" &&
            r.arm === "E" &&
            r.match.bottomStrategyRevisionId.endsWith(entries[r.bottom].sha) &&
            r.match.topStrategyRevisionId.endsWith(entries[r.top].sha),
        ),
      )
    }
  assert.throws(
    () => calibrationRows({ ...entries, a1: entries.alpha }),
    /Duplicate/,
  )
})
test("pair comparisons align by position, count draws and use only the frozen tie breaks", () => {
  const tied = evaluate(sample().reverse(), ok)
  assert.deepEqual(tied.selected.ids, ["a1", "b1"])
  assert.equal(tied.selected.different.length, 8)
  assert.deepEqual(tied.selected.points, [4, 4])
  assert.deepEqual(tied.reference.points, [7, 7])
  assert.equal(tied.reference.eligible, false)
  assert.deepEqual(evaluate(sample({ b1: "LLWL" }), ok).selected.ids, [
    "a1",
    "b2",
  ])
  const close = evaluate(sample({ b1: "LLDD", b2: "DDWW" }), ok)
  assert.deepEqual(close.pairs[0].points, [3, 3])
  assert.equal(close.pairs[0].different.length, 8)
  assert.deepEqual(
    evaluate(sample({ b1: "LLDD", b2: "LDDW" }), ok).selected.ids,
    ["a1", "b2"],
  )
})
test("no qualification by sweep, identical outcomes, missing starts, violations or repeat failure", () => {
  for (const pattern of ["LLLL", "WWWW", "WWLL"])
    assert.equal(
      evaluate(sample({ b1: pattern, b2: pattern }), ok).selected,
      null,
    )
  const rows = sample()
  assert.equal(evaluate(rows.slice(1), ok).complete, false)
  assert.equal(evaluate(rows, ok, true).selected, null)
  assert.equal(evaluate(rows, ["identical", "missing"]).selected, null)
  for (const status of [
    "player violation",
    "system timeout",
    "missing recording",
    "integrity failure",
  ]) {
    const result = evaluate([{ ...rows[0], status }, ...rows.slice(1)], ok)
    assert.equal(result.selected, null)
    assert.equal(result.byOpponent[0].points, null)
  }
})
test(
  "audit the saved run without launches and reject substituted sources and schedules",
  { skip: !process.env.CALIBRATION_AUDIT },
  (t) => {
    const name = process.env.CALIBRATION_AUDIT
    assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
    const dir = mkdtempSync(tmpdir() + "/smoke-audit-")
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const file of ["state.json", "calibration.json", "private", "raw"])
      cpSync(
        ".strategy-lab/exhibition/" + name + "/" + file,
        dir + "/" + file,
        { recursive: true },
      )
    const state = loadCalibration(dir)
    assert.equal(Object.keys(state.attempts).length, 50)
    assert(
      state.elapsed > 0 &&
        state.elapsed <= limit &&
        !state.running &&
        !state.stop,
    )
    const rows = results(dir, state, "calibration")
    assert.equal(new Set(rows.map((r) => r.view.key)).size, 48)
    assert.deepEqual(repeats(dir, state), ok)
    const report = evaluate(rows, ok)
    assert(report.complete)
    const roster = JSON.parse(readFileSync(dir + "/private/roster.json"))
    assert.deepEqual(
      roster.opponents.map((entry) => entry.id),
      report.selected?.ids ?? [],
    )
    for (const entry of roster.opponents)
      assert.equal(entry.sha, state.entries.calibration[entry.id].sha)
    state.elapsed = limit
    const before = structuredClone(state)
    run(dir, state, "calibration")
    assert.deepEqual(state, before)
    const file = dir + "/calibration.json"
    const original = readFileSync(file)
    const altered = JSON.parse(original)
    altered.rows.reverse()
    writeFileSync(file, JSON.stringify(altered))
    assert.throws(() => loadCalibration(dir, false), /manifest/)
    writeFileSync(file, original)
    rmSync(dir + "/raw/" + rows[0].key + ".gz")
    assert.throws(() => loadCalibration(dir), /ENOENT/)
    writeFileSync(sourcePath(dir, "a1", "calibration"), "changed")
    assert.throws(
      () => loadCalibration(dir, false),
      /Changed calibration Strategy/,
    )
  },
)
