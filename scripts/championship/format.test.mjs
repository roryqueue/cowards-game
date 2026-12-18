import test from "node:test"
import assert from "node:assert/strict"
import {
  bind,
  configuration,
  fixture,
  matrix,
  resolution,
  revision,
  schedule,
  standings,
} from "./format.mjs"

for (const count of [8, 12, 16])
  for (const days of [10, 12]) {
    test(count + " entries, " + days + " matchdays plus exhibition", () => {
      const config = configuration(fixture(count, days))
      const scheduleRows = schedule(config)
      const teams = config.roster.map((r) => r.id)
      const entries = Object.fromEntries(
        teams.map((team) => [team, revision("test", team, "a".repeat(64))]),
      )
      const ids = new Set()
      assert.equal(scheduleRows.length, days + 1)
      for (const [i, rows] of scheduleRows.entries()) {
        assert.equal(rows.length, 2 * count * (count - 1))
        const starts = new Set()
        for (const row of rows) {
          assert.equal(row.day, i || 1)
          assert.equal(row.stage, i ? "league" : "exhibition")
          const { matchId } = bind("test", row, entries)
          assert(!ids.has(matchId))
          ids.add(matchId)
          starts.add([row.bottom, row.top, row.first].join("/"))
        }
        for (const a of teams)
          for (const b of teams)
            if (a !== b)
              for (const first of [a, b])
                assert(starts.has([a, b, first].join("/")))
      }
      if (count === 12 && days === 12) assert.equal(ids.size, 3168 + 264)
      // Independent ledger, including draws and cross-room games.
      const results = scheduleRows
        .slice(1)
        .flat()
        .map((row, i) => ({
          ...row,
          matchId: String(i),
          winner: i % 7 === 0 ? null : i % 3 ? row.top : row.bottom,
        }))
      const table = standings(teams, results)
      const totals = teams.map((team) => {
        const played = results.filter((g) => [g.bottom, g.top].includes(team))
        const wins = played.filter((g) => g.winner === team).length
        const draws = played.filter((g) => !g.winner).length
        return {
          team,
          wins,
          draws,
          losses: played.length - wins - draws,
          points: 3 * wins + draws,
        }
      })
      for (const t of totals) {
        const peers = totals
          .filter((p) => p.points === t.points)
          .map((p) => p.team)
        const games = results.filter(
          (g) =>
            peers.includes(g.bottom) &&
            peers.includes(g.top) &&
            [g.bottom, g.top].includes(t.team),
        )
        const head =
          3 * games.filter((g) => g.winner === t.team).length +
          games.filter((g) => g.winner === null).length
        const { place, ...actual } = table.find((r) => r.team === t.team)
        assert.deepEqual(actual, { ...t, head })
        assert(place >= 1)
      }
    })
  }
test("configuration is frozen before play, rejects duplicate model, geometry and bad budgets", () => {
  const input = fixture(8, 12)
  delete input.days
  const config = configuration(input)
  assert.deepEqual([config.days, config.openingMinutes], [12, 30])
  for (const openingMinutes of [24, 31, 25.5])
    assert.throws(() => configuration({ ...input, openingMinutes }))
  assert.throws(() => configuration({ ...input, days: 11 }))
  assert.throws(() => configuration({ ...input, reserves: input.regular }))
  input.teams[1].model = input.teams[0].model
  assert.throws(() => configuration(input))
})

const game = (bottom, top, winner, i) => ({
  matchId: "m" + i,
  bottom,
  top,
  winner,
})
test("tied group head-to-head precedes wins, wins precede shared place", () => {
  const results = (pairs) =>
    standings(
      ["a", "b", "c", "d"],
      pairs.map(([x, y, w], i) => game(x, y, w === "-" ? null : w, i)),
    )
  // a and b both have 6, a won their duel but b won more Matches.
  const table = results(["aba", "ac-", "ad-", "ac-", "bcb", "bdb", "cdc"])
  assert.deepEqual(
    table.slice(0, 2).map((t) => [t.team, t.points, t.head, t.wins]),
    [
      ["a", 6, 3, 1],
      ["b", 6, 0, 2],
    ],
  )
  const secondary = results(["ab-", "ac-", "ac-", "ad-", "bcb", "cdc", "cdc"])
  assert.deepEqual(
    secondary.filter((t) => t.points === 4).map((t) => t.team),
    ["b", "a"],
  )
  const g = game("a", "b", null, 1)
  assert.throws(() => standings(["a", "b"], [g, g]))
  assert.throws(() => standings(["a", "b"], [{ ...g, winner: undefined }]))
})
test("multiway tiebreak splits only material places and exhausts without a fabricated seed", () => {
  const teams = ["a", "b", "c", "d"]
  const series = (teams, dominant) =>
    matrix(teams, fixture(4, 2).regular[0], "tiebreak", 2).map(
      ({ bottom, top }, i) =>
        game(
          bottom,
          top,
          [bottom, top].includes(dominant) ? dominant : null,
          i,
        ),
    )
  const table = standings(teams, series(teams))
  const first = series(teams, "b")
  const decision = resolution(table, 2, [first], 2)
  assert.deepEqual(decision.next, { place: 2, teams: ["a", "c", "d"] })
  const second = series(decision.next.teams)
  assert(resolution(table, 2, [first, second], 2).exhausted)
  const done = resolution(
    table,
    2,
    [first, series(decision.next.teams, "a")],
    2,
  )
  assert.equal(done.next, null)
  assert.deepEqual(done.groups, [
    { place: 1, teams: ["b"] },
    { place: 2, teams: ["a"] },
    { place: 3, teams: ["c", "d"] },
  ])
  assert(table.every((t) => t.points === 12 && t.place === 1))
  const seeded = resolution(table, 4, [first], 1)
  assert.equal(seeded.unresolvedSeeding.length, 1)
  assert.equal(seeded.next, null)
  assert.equal(seeded.exhausted, false)
})
