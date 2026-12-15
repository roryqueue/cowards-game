import assert from "node:assert/strict"
import { test } from "node:test"
import {
  pairs,
  pairMatrix,
  pairPlan,
  pairsBrief,
  hash,
  protocol,
} from "./design.mjs"
import {
  score,
  practiceScore,
  practiceContrast,
  condition,
} from "./results.mjs"
import { authorPacket } from "./feedback.mjs"
import { finishFrame } from "./report.mjs"

test("late contractions start on the intact board even with many falls", () => {
  const frames = Array.from({ length: 32 }, (_, i) => [i, "Action"])
  frames[19][1] = "Contraction · 2 squares across"
  assert.equal(finishFrame(frames), frames[18])
  assert.equal(finishFrame(frames.slice(0, 21)), frames[10])
  assert.equal(finishFrame(frames.slice(0, 3)), frames[0])
  frames[19][1] = "Action"
  assert.equal(finishFrame(frames), frames[21])
})

const entries = Object.fromEntries(
  pairs.flat().map((s) => [s, { alias: s, sha: hash(s) }]),
)
test("paired schedule has 40 distinct conditions, two existing repeats and balanced practice", () => {
  const [before, after, finals] = ["initial", "revision", "final"].map(
    (stage) => pairPlan(stage, entries),
  )
  const all = [...before, ...after, ...finals]
  assert.deepEqual([before.length, after.length, finals.length], [16, 16, 8])
  assert.equal(new Set(all.map((r) => r.key)).size, 40)
  assert(all.every((r) => r.arena === "smoke"))
  assert.deepEqual(protocol(pairsBrief).repeats, [
    before[0].key,
    finals.at(-1).key,
  ])
  assert.deepEqual(
    before.map((r) => r.match),
    after.map((r) => r.match),
  )
  for (const [i, [a, b]] of pairs.entries()) {
    const set = finals.filter((r) => r.a === a && r.b === b)
    assert.equal(new Set(set.map(condition)).size, 4)
    for (const s of [a, b]) {
      const own = before.filter((r) => r.a === s)
      assert.deepEqual(
        own.map((r) => r.slot.ordinal),
        i === 0 ? [0, 3, 0, 3] : [1, 2, 1, 2],
      )
      assert.deepEqual(
        own.map((r) => r.b),
        ["cautious", "cautious", "pincer", "pincer"],
      )
    }
  }
  assert.throws(
    () => pairPlan("initial", { ...entries, a1: entries.a2 }),
    /Duplicate/,
  )
})

test("only the prescribed four starts support an opponent comparison", () => {
  const rows = pairMatrix("initial").map((r, i) => ({
    ...r,
    result: "WWDL"[i % 4],
    status: "ok",
  }))
  for (const m of ["a", "b"])
    for (const opponent of ["cautious", "pincer"]) {
      const group = rows.filter((r) => r.a[0] === m && r.b === opponent)
      const tally = (r) => practiceScore(r, "initial", m, opponent)
      assert.equal(tally(rows).points, opponent === "cautious" ? 4 : 1)
      assert.equal(score(group), null)
      for (const change of [
        { status: "player violation" },
        { a: m + "2" },
        { stage: "revision" },
        { arena: "standard-cross" },
        group[1],
      ]) {
        assert.equal(
          tally([{ ...group[0], ...change }, ...group.slice(1)]),
          null,
        )
      }
      assert.equal(tally(group.slice(1)), null)
    }
})

test("practice contrasts match the same entrant and opening, including draws", () => {
  for (const calibrated of [true, false]) {
    const rows = pairMatrix("initial", calibrated).map((r, i) => ({
      ...r,
      result: "WLDL"[i % 4],
      status: "ok",
    }))
    const compare = (input) => practiceContrast(input, "initial", calibrated)
    const { points, different } = compare(rows.toReversed())
    assert.equal(points, 6)
    assert.equal(different.length, 4)
    for (const [left, right] of different) {
      assert.equal(left.a, right.a)
      assert.equal(condition(left), condition(right))
      assert.notEqual(left.b, right.b)
      assert.deepEqual([left.result, right.result], ["W", "D"])
    }
    assert.equal(compare(rows.slice(1)), null)
    assert.equal(compare([...rows.slice(1), rows[1]]), null)
    rows[0].status = "player violation"
    assert.equal(compare(rows), null)
  }
})

test("revision packets include both opponents and reject another sample or stage", () => {
  const rows = pairMatrix("initial").map((r) => ({
    ...r,
    result: "W",
    status: "ok",
    violations: [],
    view: {},
    practice: { moments: [{ event: 1 }, { event: 2 }, { event: 3 }] },
  }))
  for (const seat of pairs.flat()) {
    const own = rows.filter((r) => r.a === seat)
    const packet = authorPacket(own, true)
    assert.deepEqual(
      packet.starts.map((r) => r.opponent),
      ["cautious", "cautious", "pincer", "pincer"],
    )
    assert.deepEqual(
      packet.exchanges.map((e) => e.start),
      [3, 1, 2],
    )
    assert.doesNotMatch(
      JSON.stringify(packet),
      /a1|b1|a2|b2|strategyMemory|objective|source|final/,
    )
    for (const row of [
      rows.find((r) => r.a !== seat),
      own[1],
      { ...own[0], stage: "revision" },
    ]) {
      assert.throws(() => authorPacket([row, ...own.slice(1)], true))
    }
  }
})
