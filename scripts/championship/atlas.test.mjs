import test from "node:test"
import { rules as currentRules } from "./format.mjs"
import assert from "node:assert/strict"
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  validateCanonicalArena,
  validateCanonicalInitialGameState,
} from "@cowards/spec"
import { board, simulate } from "./authors/sdk.mjs"
import { current, generate, validate } from "./atlas/generate.mjs"
import {
  shape,
  checkUnique,
  layout,
  screen,
  turn,
  released,
} from "./atlas/geometry.mjs"
import {
  seal,
  settings,
  verifyOpening,
  releaseProof,
  allocation,
} from "./atlas/commit.mjs"
import { forkPool, reports, revise, freezeInput } from "./atlas/pool.mjs"
import { cupBatch } from "./atlas/cup.mjs"
import { gallery, preview } from "./atlas/gallery.mjs"
import { prepare, Season } from "./season.mjs"
import {
  configuration,
  fixture,
  practice,
  rules,
  format,
  matrix,
} from "./format.mjs"
import samples from "./atlas/practice.json" with { type: "json" }
const seed = "1".repeat(64)
const pool = generate(seed)
const boards = pool.slots.map(current)
const clone = globalThis.structuredClone
test("seeded screening keeps four partitions disjoint and mixes both schedules", () => {
  assert.deepEqual(generate(seed), pool)
  const info = validate(pool)
  assert.equal(info.slice(0, 10).filter((x) => x.symmetric).length, 7)
  assert.equal(info.slice(0, 12).filter((x) => x.symmetric).length, 9)
  assert.deepEqual(
    info.slice(39, 41).map((x) => x.symmetric),
    [true, false],
  )
  checkUnique([...samples, ...pool.slots.flatMap((s) => s.options)])
  for (const b of CANONICAL_ARENA_CATALOG_V1_37.arenas)
    assert(released().has(shape(b.terrainStones)))
  for (const b of boards) {
    assert(screen(b).routes.every((n) => n >= 2))
    const t = b.terrainStones
    const mirror = t.map(({ x, y }) => ({ x: 11 - x, y }))
    assert.equal(shape(t), shape(mirror))
    assert.equal(shape(t), shape(t.map(({ x, y }) => ({ x: y, y: 11 - x }))))
    assert.throws(
      () =>
        checkUnique([
          b,
          layout({
            ...b,
            terrainStones: t.map(turn),
            atlasStarts: b.atlasStarts
              .slice(8)
              .concat(b.atlasStarts.slice(0, 8))
              .map(turn),
          }),
        ]),
      /Duplicate/,
    )
  }
  const exposed = gallery()
  assert(samples.every((b) => exposed.includes(b.id)))
  assert(
    !exposed.includes(seed) && boards.every((b) => !exposed.includes(b.id)),
  )
  assert(preview(pool, []).includes(boards[0].id))
})
test("invalid square, duplicate ID position, wrong physical half, terrain overlap and forged digest", () => {
  const { atlasStarts: starts, terrainStones: stones } = samples[0]
  for (const p of [
    { x: -1, y: 10 },
    { x: 1.5, y: 9 },
    { x: 5, y: 4 },
    starts[1],
    { ...starts[0], facing: "DOWN" },
  ])
    assert.throws(() => board(stones, [p, ...starts.slice(1)]))
  assert.throws(() => board(stones, starts.slice(1)))
  assert.throws(() => board([starts[2]], starts))
  const b = board(stones, starts)
  assert(validateCanonicalArena(b).ok)
  for (const patch of [
    { id: practice.id },
    { id: samples[1].id },
    { initialBounds: { ...b.initialBounds, minX: 1 } },
    { terrainStones: [] },
    { atlasStarts: undefined },
  ])
    assert(!validateCanonicalArena({ ...b, ...patch }).ok)
  assert(!CANONICAL_ARENA_CATALOG_V1_37.arenas.some((a) => a.id === b.id))
})
test("both relative programs see the same ID order and correct facing across the four starts", () => {
  for (const b of samples) {
    const seen = new Map()
    const agent = {
      selectActivations(i) {
        assert.equal(i.startingSide, "bottom")
        for (const s of i.mySoldiers.filter((s) => s.status === "ACTIVE")) {
          if (!seen.has(s.id)) seen.set(s.id, s)
        }
        return { activationOrders: [], strategyMemory: null }
      },
      soldierBrain: () => ({
        action: { type: "TURN_TO_STONE" },
        soldierMemory: null,
      }),
    }
    for (let ordinal = 0; ordinal < 4; ordinal++) {
      seen.clear()
      const { opening, events } = simulate(agent, agent, {
        ordinal,
        starts: b.atlasStarts,
        stones: b.terrainStones,
      })
      assert(!events.some((e) => e.type === "RUNTIME_VIOLATION"))
      assert(validateCanonicalInitialGameState(opening).ok)
      assert.equal(seen.size, 16)
      for (const [i, s] of opening.soldiers.entries()) {
        assert.deepEqual(s.position, b.atlasStarts[i])
        assert.deepEqual(
          seen.get(s.id).position,
          i < 8 ? s.position : turn(s.position),
        )
        assert.equal(seen.get(s.id).facing, "UP")
      }
      const altered = clone(opening)
      altered.soldiers[0].facing = "LEFT"
      assert(!validateCanonicalInitialGameState(altered).ok)
    }
  }
})
test("edit history retains original, rationale and alternative, with cross-partition veto", () => {
  const p = clone(pool)
  const slot = p.slots[1]
  revise(p, 1, { option: 2, name: "Moor", reason: "Preserve left approach" })
  assert.equal(current(slot).name, "Moor")
  assert.deepEqual(slot.options[0], boards[1])
  assert.equal(slot.edits[0].reason, "Preserve left approach")
  assert.throws(
    () =>
      revise(p, 1, {
        reason: "Disallowed",
        terrainStones: boards[37].terrainStones,
        atlasStarts: boards[37].atlasStarts,
      }),
    /reserved/,
  )
  assert.throws(() => revise(p, 1, { reason: "Copy", name: "X" }))
})
for (const days of [10, 12])
  test(
    "private commitments and parallel Cup stage gates over " + days + " days",
    () => {
      const { teams, cutoff } = fixture(12, days)
      const meta = settings({ rules, practice, days, roster: teams, cutoff })
      const selected = [...boards.slice(0, days), ...boards.slice(12, 35)]
      const atlas = seal(meta, selected)
      const { commitment, root, openings } = atlas
      assert.equal(allocation(days).length, days + 23)
      assert.equal(new Set(openings.map((o) => o.salt)).size, days + 23)
      assert.notEqual(seal(meta, selected).root, root)
      assert(!JSON.stringify(commitment).includes(selected[0].geometry))
      const input = { format, days, teams, cutoff, atlas }
      const config = configuration(input)
      assert.equal(config.reserves.length, 2)
      assert.deepEqual(releaseProof(atlas, "tie-2").board, config.reserves[1])
      assert.throws(() => releaseProof(atlas, "tie-3"))
      assert.throws(() => configuration({ ...input, openingMinutes: 25 }))
      const proof = openings[0]
      assert(verifyOpening(root, commitment, proof))
      assert.throws(() => verifyOpening("0".repeat(64), commitment, proof))
      for (const patch of [
        { salt: openings[1].salt },
        { slot: openings[1].slot },
        { board: { ...proof.board, name: "Edit" } },
      ])
        assert.throws(() =>
          verifyOpening(root, commitment, { ...proof, ...patch }),
        )
      const reversed = clone(atlas)
      reversed.openings.reverse()
      assert.throws(() => configuration({ ...input, atlas: reversed }))
      const pairs = Array.from({ length: 4 }, (_, i) =>
        teams.slice(i * 2, i * 2 + 2).map((t) => t.id),
      )
      for (const [stage, n, boards] of [
        ["quarter", 4, 3],
        ["semi", 2, 5],
        ["final-a", 1, 3],
        ["final-b", 1, 4],
        ["quarter-reserve/2", 2, 1],
        ["final-reserve/1", 1, 1],
      ]) {
        const ties = pairs.slice(0, n)
        let checks = 0
        assert.equal(
          cupBatch(atlas, stage, ties, (r) => {
            checks++
            return r
          }).length,
          boards,
        )
        assert.equal(checks, 4 * n * boards)
        assert.throws(() =>
          cupBatch(atlas, stage, ties, (r) => (r.ordinal === 3 ? null : r)),
        )
      }
      assert.throws(() =>
        cupBatch(atlas, "quarter", pairs.slice(0, 3), (r) => r),
      )
      assert.throws(() =>
        cupBatch(atlas, "semi-reserve/3", pairs.slice(0, 1), (r) => r),
      )
    },
  )
test("release after restart opens only the completed board and never discloses a future salt", (t) => {
  const dir = mkdtempSync(tmpdir() + "/atlas-")
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const data = freezeInput(dir, pool, fixture(2, 2))
  const folder = dir + "/season"
  prepare(folder, data)
  const backend = {
    validate: () => true,
    execute: () => {},
    evidence: (_, r) => ({ ...r, winner: r.bottom }),
  }
  const restart = () => new Season(folder, { backend })
  const s = restart()
  s.open()
  for (const team of s.teams) {
    const packet = s.author(team, 1, "start")
    assert(!JSON.stringify(packet).includes("atlasStarts"))
    s.author(team, 1, "submit", { source: "fixture" })
    s.author(team, 1, "finish")
  }
  s.freeze()
  assert.throws(() => s.release())
  assert.deepEqual(s.feed(s.teams[0]), [])
  assert.throws(() => s.feed(s.teams[0], s.s.batch.jobs[4].matchId))
  s.play()
  assert.deepEqual(restart().feed(s.teams[0]), [])
  const data1 = restart().release()
  assert.deepEqual(data1.opening, data.atlas.openings[0])
  assert.deepEqual(restart().release(), data1)
  const feed = JSON.stringify(restart().feed(s.teams[1]))
  for (const o of data.atlas.openings.slice(1)) {
    assert(!feed.includes(o.salt) && !feed.includes(o.board.id))
  }
  assert.equal(matrix(s.teams, boards[0], "league", 1).length, 4)
})

test("a fresh ruleset keeps designs and discards old results and approvals", (t) => {
  const source = mkdtempSync(tmpdir() + "/atlas-legacy-")
  t.after(() => rmSync(source, { recursive: true, force: true }))
  const dir = source + "/fresh"
  const original = clone(pool)
  revise(original, 1, { option: 2, reason: "Keep this alternative" })
  const expected = clone(original)
  revise(original, 1, { review: true, reason: "Historical approval" })
  const saved = JSON.stringify(original)
  writeFileSync(source + "/pool.json", saved)
  writeFileSync(source + "/jobs.json", "[{}]")
  writeFileSync(source + "/trial-0.json", "{}")
  assert.throws(() => reports(source, original), /Incompatible calibration/)
  writeFileSync(source + "/rules.json", '{"rules":"obsolete"}')
  assert.throws(() => reports(source, original), /Incompatible calibration/)
  for (const file of ["operator.lock", "frozen.json"]) {
    writeFileSync(source + "/" + file, "{}")
    assert.throws(() => forkPool(source, dir), /busy|frozen/)
    rmSync(source + "/" + file)
  }
  const fresh = forkPool(source, dir)
  assert.deepEqual(fresh, expected)
  assert.deepEqual(
    JSON.parse(readFileSync(dir + "/pool.json", "utf8")),
    expected,
  )
  assert.deepEqual(readdirSync(dir).sort(), [
    "jobs.json",
    "pool.json",
    "rules.json",
  ])
  assert.deepEqual(JSON.parse(readFileSync(dir + "/rules.json", "utf8")), rules)
  assert.deepEqual(reports(dir, fresh), Array(35).fill(null))
  assert.throws(() => forkPool(source, dir), /EEXIST/)
  assert.equal(readFileSync(source + "/pool.json", "utf8"), saved)
  assert.equal(readFileSync(source + "/jobs.json", "utf8"), "[{}]")
  assert.equal(readFileSync(source + "/trial-0.json", "utf8"), "{}")
})

test("freeze needs a complete calibration and a geometry-specific review, edits invalidate it", (t) => {
  const dir = mkdtempSync(tmpdir() + "/atlas-calibration-")
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const p = clone(pool)
  const jobs = boards
    .slice(0, 35)
    .flatMap((board) =>
      Array.from({ length: 12 }, (_, ordinal) => ({ board, ordinal })),
    )
  // Synthetic summaries exercise the accounting gate without running an event.
  const save = (file, data) =>
    writeFileSync(dir + "/" + file + ".json", JSON.stringify(data))
  save("jobs", jobs)
  const input = fixture(8, 10)
  assert.throws(() => freezeInput(dir, p, input), /Incompatible calibration/)
  save("rules", currentRules)
  assert.throws(() => freezeInput(dir, p, input), /Finish calibration/)
  for (const [i, { board, ordinal }] of jobs.entries()) {
    save("trial-" + i, {
      geometry: board.geometry,
      ordinal,
      result: {
        side: "draw",
        initiative: "draw",
        contact: true,
        sealed: i < 4,
        early: false,
        wipe: false,
        contraction: 1,
        shrinks: 1,
      },
    })
  }
  assert.throws(() => freezeInput(dir, p, input), /Review slot 1/)
  revise(p, 0, { review: true, reason: "Synthetic review of simulated seal" })
  const saved = JSON.parse(readFileSync(dir + "/trial-0.json", "utf8"))
  save("trial-0", { ...saved, result: {} })
  assert.throws(
    () => freezeInput(dir, p, input),
    /Incomplete calibration result/,
  )
  save("trial-0", saved)
  const committed = freezeInput(dir, p, input)
  const { regular, reserves } = configuration(committed)
  assert.deepEqual(regular, boards.slice(0, 10))
  assert.deepEqual(reserves, boards.slice(12, 14))
  assert.equal(committed.atlas.openings.length, 33)
  assert(!JSON.stringify(committed).includes(p.seed))
  for (const b of boards.slice(35))
    assert(!JSON.stringify(committed).includes(b.id))
  revise(p, 0, { option: 2, reason: "Move the passage for an edit test" })
  assert.throws(() => freezeInput(dir, p, input), /Finish calibration/)
  assert.deepEqual(regular[0], boards[0])
})
