import test from "node:test"
import assert from "node:assert/strict"
import {
  bind,
  configuration,
  digest,
  resolution,
  standings,
  fixture,
  hash,
  matrix,
  practice,
  revision,
  schedule,
} from "./format.mjs"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { publish } from "./spectator/export.mjs"
import {
  clearance,
  closedBatches,
  programs,
  safe,
} from "./spectator/evidence.mjs"
import { inspect, rank } from "./spectator/highlights.mjs"
import { codePage, matchPage } from "./spectator/pages.mjs"
import { fixtures } from "./spectator/report.mjs"

test("count only actual changes in the ACTIVE lead, across ties and confirmations", () => {
  const counts = [
    [8, 8],
    [8, 5],
    [8, 5],
    [5, 5],
    [3, 4],
    [2, 3],
    [0, 1],
  ]
  const pieces = (n) => Array.from({ length: 8 }, (_, i) => (i < n ? i * 5 : 4))
  const frames = counts.map(([a, b], i) => [
    i,
    "",
    1,
    1,
    1,
    0,
    [...pieces(a), ...pieces(b)],
  ])
  const extra = frames.splice(4, 1)
  const events = counts.map((_, sequence) => ({
    sequence,
    type: "PUSH_RESOLVED",
    payload: {
      soldierId: "top-soldier-3",
      targetSoldierId: sequence === 2 ? "top-soldier-2" : "bottom-soldier-1",
    },
  }))
  events.push({ type: "MATCH_ENDED" })
  const h = inspect(
    { packed: { bottom: "a", top: "b", frames, extra }, events },
    "b",
  )
  assert.deepEqual(h.reversals, [4])
  assert.equal(h.changes.length, 6)
  assert.equal(h.comeback, 3)
  assert(h.collapse && h.close)
  assert.equal(h.star.name, "Orange 3")
  assert.equal(h.star.sequences.length, 6)
  assert.throws(() => inspect({ packed: {}, events: [] }, null))
})

test("both physical sides, retained entries, reserve and two distinct finalist locks", () => {
  const season = "demo"
  const sources = ["one", "two", "three"].map((text) => [hash(text), text])
  const load = (h) => new Map(sources).get(h)
  const [a, b, c] = sources.map(([h]) => h)
  const first = { a: revision(season, "a", a), b: revision(season, "b", b) }
  const second = { a: revision(season, "a", c), b: first.b }
  const grants = { a: [a, c], b: [b] }
  const unique = new Set()
  for (const [stage, count, lock] of [
    ["tiebreak", 1, first],
    ["final-a", 3, first],
    ["final-b", 4, second],
    ["final-reserve/1", 1, second],
  ]) {
    for (let i = 1; i <= count; i++)
      for (const condition of matrix(["a", "b"], practice, stage, i)) {
        const row = bind(season, condition, lock)
        const code = programs(row, lock, grants, load)
        unique.add(code.find((c) => c.team === "a").file)
        assert.equal(code.find((c) => c.team === "b").source, "two")
        assert.equal(
          code.find((c) => c.team === "a").source,
          lock === first ? "one" : "three",
        )
        assert.deepEqual(
          code.map((c) => c.team),
          [row.bottom, row.top],
        )
        for (const [approval, get] of [
          [{}, load],
          [grants, () => null],
          [grants, () => "altered"],
        ]) {
          assert.throws(
            () => programs(row, lock, approval, get),
            (e) => e.message.includes(row.matchId),
          )
        }
        assert.throws(() =>
          programs(row, lock === first ? second : first, grants, load),
        )
        const page = matchPage(
          { ...row, programs: code },
          { opening: {}, packed: {}, events: [] },
          null,
          "test",
        )
        assert(page.includes('id="fixture" hidden'))
        assert(code.every((c) => page.includes(c.file)))
      }
  }
  assert.equal(unique.size, 2)
})
test("reject credentials, keep hostile markup inert, never open active or league-only live exports", () => {
  for (const value of [
    "// password = 'foo'",
    "// sk-123456789012",
    "\u202e",
    "\0",
  ])
    assert.throws(() => safe(value))
  const html = codePage({
    team: "a",
    id: "r",
    sourceHash: "test",
    source: safe("</code><script>alert(1)</script>&"),
  })
  assert(!html.includes("<script>"))
  assert(html.includes("&lt;/code&gt;"))
  for (const rehearsal of [false, true])
    for (const stage of ["ready", "open", "verified", "released"]) {
      assert.throws(
        () =>
          closedBatches({
            config: { rehearsal, days: 2 },
            s: { stage, releases: [] },
            day: 2,
          }),
        /closed disposable/,
      )
    }
})
const sample = {
  hook: { sequence: 1, text: "Watch Blue 1" },
  reversals: [],
  close: false,
  comeback: 0,
  pushes: 2,
}
test("upsets use earlier days only, pins override but cannot reveal playoff participants", () => {
  const games = [1, 1, 2, 2].map((day, i) => ({
    key: "g" + i,
    matchId: "m" + i,
    day,
    stage: "league",
    arena: "field" + day,
    bottom: "a",
    top: "b",
    first: "b",
    winner: i < 2 ? "a" : "b",
    highlights: sample,
  }))
  games.push({
    ...games[0],
    stage: "final-b",
    key: "private",
    bottom: "finalist",
  })
  const ranked = rank(games, ["a", "b"], 1, ["g3"])
  assert.deepEqual(ranked.picks, ["g3", "g0"])
  assert.deepEqual(ranked.rounds, ["g0", "g3"])
  assert.equal(games[0].upset, false)
  assert(games[2].upset && games[3].upset)
  assert(games[0].consequential)
  assert.throws(() => rank(games, ["a", "b"], 1, ["private"]))
  assert.doesNotMatch(
    JSON.stringify(fixtures({ games, ...ranked })),
    /winner|finalist|private|upset|rating|table/,
  )
})
test("12 entrants × 12 days plus Smoke, one ranked index over 3,432 synthetic results", () => {
  const c = configuration(fixture(12, 12))
  const games = schedule(c)
    .flat()
    .map((r, i) => ({
      ...r,
      key: String(i),
      matchId: "m" + i,
      highlights: sample,
      winner: i % 3 === 0 ? null : r.bottom,
    }))
  const result = rank(
    games,
    c.roster.map((t) => t.id),
    c.cutoff,
  )
  assert.equal(new Set(result.ranking).size, 3432)
  assert.equal(result.rounds.length, 12)
  assert.equal(result.picks.length, 5)
  assert.equal(result.ordinary.length, 5)
  assert(result.ordinary.every((k) => !result.picks.includes(k)))
  assert.equal(
    result.table[0].wins + result.table[0].losses + result.table[0].draws,
    528,
  )
})

test("a closed review is tied to its release and a missing team grant leaves no partial archive", (t) => {
  const root = mkdtempSync(join(tmpdir(), "spectator-closure-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const config = configuration(fixture(2, 2))
  const plan = { id: "demo" }
  const teams = config.roster.map((t) => t.id)
  const entries = Object.fromEntries(
    teams.map((team) => [team, revision(plan.id, team, hash(team))]),
  )
  const locks = Object.fromEntries(
    teams.map((team) => [
      team,
      { selected: entries[team], locked: 1, statement: "" },
    ]),
  )
  const s = { stage: "released", days: [locks, locks], releases: [] }
  const season = {
    config,
    plan,
    s,
    teams,
    day: 2,
    boards: [],
    releaseData: (ref) => ref.data,
    load: () => assert.fail("premature source read"),
  }
  const [opening, ...days] = schedule(config)
  const league = []
  for (const [i, conditions] of days.entries()) {
    const day = i + 1
    const jobs = (i ? conditions : [...opening, ...conditions]).map((row) =>
      bind(plan.id, row, entries),
    )
    const games = jobs.map(({ matchId, bottom, top, stage }) => ({
      matchId,
      bottom,
      top,
      stage,
      winner: teams[0],
    }))
    league.push(...games.filter((g) => g.stage === "league"))
    const table = standings(teams, league)
    const id = "day-" + day
    const data = {
      id,
      day,
      games,
      table,
      decision: i ? resolution(table, 1) : null,
      statements: Object.fromEntries(teams.map((t) => [t, ""])),
    }
    s.releases.push({ id, locked: 2, data, jobs, hash: digest(data) })
  }
  const expected = clearance(season, closedBatches(season))
  const target = join(root, "archive")
  assert.throws(() => publish(season, expected, target), /Review this exact/)
  assert.throws(
    () =>
      publish(season, { ...expected, closed: true, releases: "wrong" }, target),
    /Review this exact/,
  )
  assert.throws(
    () => publish(season, { ...expected, closed: true, approvals: {} }, target),
    /Incomplete or unsafe Strategy for match:/,
  )
  assert.deepEqual(readdirSync(root), [])
  s.releases[0].jobs[0].topRevision = entries[teams[0]]
  assert.throws(() => closedBatches(season), /Wrong frozen schedule for match:/)
})
