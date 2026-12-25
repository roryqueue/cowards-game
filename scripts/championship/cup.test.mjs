import { recovery } from "./batch.mjs"
import assert from "node:assert/strict"
import test from "node:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  fixture,
  configuration,
  rules,
  practice,
  schedule,
  bind,
  revision,
} from "./format.mjs"
import { allocation, seal, settings } from "./atlas/commit.mjs"
import { disposableBoards } from "./atlas/generate.mjs"
import {
  cupRelease,
  cupSchedule,
  nextCup,
  participants,
  seedsFor,
} from "./cup.mjs"
import { prepare, Season } from "./season.mjs"
import { trial } from "./inaugural.mjs"
import { closedBatches, clearance } from "./spectator/evidence.mjs"

const edition = { year: 2026, number: 1 }
const boards = disposableBoards(35, [], "matrix")
for (const n of [8, 12, 16])
  for (const days of [10, 12]) {
    test(
      n +
        " × " +
        days +
        " includes a complete seeded Cup, independent scores and author counts",
      () => {
        const { teams, format, cutoff } = fixture(n, days)
        const ids = teams.map((t) => t.id)
        const atlas = seal(
          settings({ rules, practice, roster: teams, days, cutoff, edition }),
          boards.slice(0, allocation(days).length),
        )
        const config = configuration({
          format,
          teams,
          days,
          cutoff,
          atlas,
          edition,
        })
        const season = {
          config,
          plan: { id: "scale" },
          s: { days: Array(days) },
        }
        const [exhibition, ...league] = schedule(config)
        assert.equal(exhibition.length, 2 * n * (n - 1))
        assert.equal(league.flat().length, 2 * n * (n - 1) * days)
        const taken = new Set(config.regular.map((b) => b.id))
        const decision = {
          groups: ids.map((team, i) => ({ teams: [team], place: i + 1 })),
          next: null,
        }
        let prior = { day: days, decision, table: [] },
          games = 0,
          authors = 0
        const brackets =
          cutoff === 8
            ? [
                [
                  [1, 8],
                  [4, 5],
                  [2, 7],
                  [3, 6],
                ],
                [
                  [1, 4],
                  [2, 3],
                ],
                [[1, 2]],
                [[1, 2]],
              ]
            : [
                [
                  [1, 4],
                  [2, 3],
                ],
                [[1, 2]],
                [[1, 2]],
              ]
        for (const expected of brackets) {
          const day = prior.day + 1
          const plan = nextCup(config, prior)
          assert.deepEqual(
            plan.ties.map((t) => t.teams),
            expected.map((pair) => pair.map((i) => ids[i - 1])),
          )
          const seats = participants(plan)
          const entries = {}
          const turns = {}
          for (const [team, cup] of Object.entries(seats)) {
            entries[team] = revision("scale", team, String(day))
            turns[team] = {
              started: 1,
              locked: 2,
              selected: entries[team],
              statement: "",
              cup,
            }
            authors++
          }
          season.s.days.push(turns)
          const { id, rows, openings } = cupSchedule(config, plan, day)
          const seen = new Set(
            rows.map((r) => [r.arena, r.bottom, r.top, r.first].join()),
          )
          assert.equal(seen.size, rows.length)
          for (const { board } of openings) {
            assert(!taken.has(board.id))
            taken.add(board.id)
            for (const pair of expected)
              for (const a of pair)
                for (const first of pair)
                  assert(
                    seen.has(
                      [
                        board.id,
                        ids[a - 1],
                        ids[pair.find((t) => t !== a) - 1],
                        ids[first - 1],
                      ].join(),
                    ),
                  )
          }
          const ref = {
            id,
            jobs: rows.map((r) => bind("scale", r, entries)),
            locked: 3,
          }
          const results = ref.jobs.map((j) => ({
            ...j,
            winner:
              j.ordinal === 0
                ? null
                : [j.bottom, j.top].sort(
                    (a, b) => ids.indexOf(a) - ids.indexOf(b),
                  )[0],
          }))
          prior = cupRelease(season, prior, ref, results, day).data
          for (const tie of prior.cup.ties) {
            const count = { quarter: 3, semi: 5, "final-a": 3, "final-b": 7 }[
              plan.stage
            ]
            assert.deepEqual(tie.score, [10 * count, count])
          }
          games += rows.length
        }
        assert.equal(prior.cup.champion, ids[0])
        assert.equal(games, cutoff === 8 ? 116 : 68)
        assert.equal(authors, cutoff === 8 ? 16 : 8)
        if (n === 12 && days === 12)
          assert.deepEqual(
            [league.flat().length, exhibition.length, n * days],
            [3168, 264, 144],
          )
      },
    )
  }

test("a shared seed lot never resolves championship or qualification", () => {
  const config = { edition, cutoff: 4 }
  const groups = [
    { place: 1, teams: ["a"] },
    { place: 2, teams: ["b", "c", "d"] },
  ]
  const seeds = seedsFor(config, { groups })
  groups[1].teams.reverse()
  assert.deepEqual(seedsFor(config, { groups }), seeds)
  assert.throws(() =>
    seedsFor(config, { groups, next: groups[0], exhausted: true }),
  )
})

test("semifinal submission recovery, release barriers, interrupted tie, carry-over, reserves and final locks", (t) => {
  const root = mkdtempSync(tmpdir() + "/cup-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/season"
  const teams = fixture(5, 2).teams
  prepare(dir, trial(teams, 4))
  let fail = false
  const results = new Map()
  const backend = {
    validate: () => true,
    execute(_, r) {
      if (fail) throw Error("technical failure")
      const { stage, arena, first, day, bottom, top, matchId } = r
      const winner =
        stage === "league" || stage === "final-a"
          ? [bottom, top].sort()[0]
          : stage === "final-b" && r.ordinal !== 0
            ? [bottom, top].sort()[1]
            : stage === "semi" && [bottom, top].includes("team-2")
              ? "team-2"
              : null
      results.set(matchId, {
        stage,
        arena,
        first,
        day,
        bottom,
        top,
        matchId,
        winner,
      })
    },
    evidence(_, r) {
      assert(results.has(r.matchId))
      return results.get(r.matchId)
    },
  }
  let now = 100000,
    replacement
  const restart = () => new Season(dir, { backend, clock: () => now })
  let s = restart()
  const lock = () => {
    for (const team of s.active) {
      const start = s.author(team, s.day, "start")
      if (s.day > 1) {
        assert.equal(start.deadline - start.started, 900000)
        assert.equal(start.workspace.note, team)
      } else s.author(team, s.day, "workspace", { files: { note: team } })
      if (start.cup?.stage === "semi" && team === "team-4") {
        now = start.deadline - 425000
        const prior = s.current[team].incumbent.id
        const submit = () =>
          s.author(team, s.day, "submit", { source: "semifinal replacement" })
        backend.validate = () => {
          throw Error("Compiler unavailable")
        }
        assert.throws(submit, /Author worker failed/)
        const saved = restart().current[team]
        assert.equal(saved.selected.id, prior)
        assert.equal(saved.activity.at(-1).status, "technical")
        assert.equal(saved.selections.length, 0)
        backend.validate = () => true
        now += 1000
        replacement = submit().id
        assert.notEqual(replacement, prior)
        assert.equal(s.current[team].deadline, start.deadline)
        assert.equal(s.current[team].selections.length, 1)
      } else if (
        s.day === 1 ||
        (start.cup?.stage === "final-b" && team === "team-1")
      )
        s.author(team, s.day, "submit", { source: "private-" + team + s.day })
      else s.author(team, s.day, "retain")
      s.author(team, s.day, "finish")
    }
    s.freeze()
  }
  for (let i = 0; i < 2; i++) {
    s.open()
    lock()
    s.play()
    s.release()
  }
  const original = s.latest()
  assert.throws(() => closedBatches(s))
  s.cup()
  assert.throws(() => s.author("team-5", 3, "start"))
  lock()
  const affected = s.s.batch.jobs.filter((row) =>
    [row.bottom, row.top].includes("team-4"),
  )
  assert.equal(affected.length, 20)
  for (const row of affected)
    assert.equal(
      (row.bottom === "team-4" ? row.bottomRevision : row.topRevision).id,
      replacement,
    )
  s.play(19)
  fail = true
  assert.throws(() => s.play(), /technical/)
  assert.throws(() => s.release())
  assert.throws(() => s.feed("team-1", s.s.batch.jobs[0].matchId))
  assert.deepEqual(s.latest(), original)
  fail = false
  s = restart()
  const lengths = []
  while (true) {
    lengths.push(s.s.batch.jobs.length)
    assert.equal(recovery(s, () => []).counts.pending, s.s.batch.jobs.length)
    const previous = s.latest()
    s.play()
    assert.deepEqual(s.latest(), previous)
    const data = s.release()
    assert.deepEqual(data.table, original.table)
    assert.deepEqual(restart().release(), data)
    const feed = JSON.stringify(s.feed("team-2"))
    assert(!feed.includes("private-"))
    for (const o of s.config.atlas.openings)
      if (!s.s.releases.some((r) => r.jobs.some((j) => j.arena === o.board.id)))
        assert(!feed.includes(o.salt) && !feed.includes(o.board.id))
    if (data.cup.champion) break
    assert.throws(() => closedBatches(s))
    s.cup()
    if (s.s.stage === "open") lock()
  }
  assert.deepEqual(lengths, [40, 4, 4, 12, 16, 4, 4])
  const batches = closedBatches(s)
  const final = batches.at(-1)
  assert.equal(final.data.cup.champion, "team-1")
  assert.equal(final.data.cup.ties[0].bySeed, true)
  assert.deepEqual(final.entries, batches.at(-3).entries)
  assert.equal(clearance(s, batches).approvals["team-1"].length, 2)
  assert.equal(s.audit().rounds.length, 18)
  assert.throws(() => s.cup())
  s.s.releases.at(-1).jobs[0].bottomRevision = batches.at(-4).entries["team-1"]
  assert.throws(() => closedBatches(s))
})

test("filtered scouting indexes releases, including reserves, without opening future games", async (t) => {
  const { seatTools } = await import("./authors/loop.mjs")
  const root = mkdtempSync(tmpdir() + "/scout-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/demo"
  prepare(dir, trial(fixture(4, 2).teams, 4))
  const s = new Season(dir)
  s.open()
  const [a, b, c, d] = s.teams
  const seat = s.author(a, 1, "start")
  const feed = [
    { table: [], games: [] },
    {
      table: [{ team: a, points: 3 }],
      games: [
        { bottom: a, top: b, matchId: "released", private: "secret" },
        { bottom: c, top: d, matchId: "unrelated" },
      ],
    },
  ]
  const tool = seatTools(
    s,
    a,
    { session: seat.session, signal: new globalThis.AbortController().signal },
    feed,
  )
  const ask = (day, section, team) =>
    tool({ tool: "feed", args: { day, section, team } })
  assert.deepEqual(JSON.parse((await ask(2, "standings")).text), {
    table: feed[1].table,
  })
  assert.deepEqual(JSON.parse((await ask(2, "games", b)).text), [
    { bottom: a, top: b, matchId: "released" },
  ])
  await assert.rejects(ask(3, "games"))
  await assert.rejects(ask(1, "games", "unknown"))
})

test("all six conditional forecasts include reserve, identity, compute, and retry headroom", async () => {
  const { scenario } = await import("./forecast.mjs")
  for (const n of [8, 12, 16])
    for (const days of [10, 12]) {
      const r = scenario(n, days)
      const cup = n === 8 ? 3 : 4
      const calls = 64 + 32 * (days - 1 + 2 + 1 + cup + 1)
      const fixed = 15 + { 8: 20, 12: 32, 16: 50 }[n]
      assert.equal(r.ceiling, fixed + 0.043008 * calls)
      assert(
        r.withinBudget &&
          r.hits < r.misses &&
          r.misses < r.ceiling &&
          r.ceiling < 100,
      )
      assert.equal(r.extra, 4 * n * (n - 1) + (n === 8 ? 3 : 7) * 8)
    }
})
