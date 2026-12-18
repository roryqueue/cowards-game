import assert from "node:assert/strict"
import { cupBatch } from "./atlas/cup.mjs"
import { bind, digest, points } from "./format.mjs"

// Shared league places stay shared. Only seed order uses this committed lot.
export function seedsFor({ edition, cutoff }, decision) {
  assert(edition && decision && !decision.next, "Resolve league first")
  const lot = (t) => digest([edition.year, edition.number, t])
  const seeds = decision.groups
    .filter((g) => g.place <= cutoff)
    .flatMap((g) => g.teams.toSorted((a, b) => lot(a).localeCompare(lot(b))))
  assert.equal(seeds.length, cutoff)
  assert.equal(new Set(seeds).size, cutoff)
  return seeds
}

function start(stage, seeds, pairs) {
  return {
    stage,
    seeds,
    reserve: 0,
    ties: pairs.map((teams) => ({ teams, score: [0, 0], winner: null })),
  }
}
export function nextCup(config, previous) {
  assert(config.edition && previous && previous.day >= config.days)
  const seeds = seedsFor(config, previous.decision)
  const last = previous.cup
  if (!last) {
    const bracket =
      seeds.length === 8
        ? [
            [1, 8],
            [4, 5],
            [2, 7],
            [3, 6],
          ]
        : [
            [1, 4],
            [2, 3],
          ]
    return start(
      seeds.length === 8 ? "quarter" : "semi",
      seeds,
      bracket.map((p) => p.map((n) => seeds[n - 1])),
    )
  }
  assert.deepEqual(last.seeds, seeds)
  assert(!last.champion, "Cup complete")
  const { stage, ties, reserve } = last
  if (stage === "final-a") return { ...last, stage: "final-b" }
  if (ties.some((t) => !t.winner)) {
    assert(reserve < 2)
    return { ...last, reserve: reserve + 1 }
  }
  const winners = ties.map((t) => t.winner)
  if (stage === "quarter")
    return start("semi", seeds, [winners.slice(0, 2), winners.slice(2)])
  assert.equal(stage, "semi")
  return start("final-a", seeds, [winners])
}
export function participants(plan) {
  return Object.fromEntries(
    plan.ties.flatMap(({ teams, winner, score }, i) =>
      winner
        ? []
        : teams.map((team, side) => [
            team,
            {
              stage: plan.stage,
              tie: i + 1,
              side,
              opponent: teams[1 - side],
              seed: plan.seeds.indexOf(team) + 1,
              opponentSeed: plan.seeds.indexOf(teams[1 - side]) + 1,
              score: [score[side], score[1 - side]],
            },
          ]),
    ),
  )
}
export function cupSchedule(config, plan, day) {
  const stage = plan.reserve
    ? plan.stage.split("-")[0] + "-reserve/" + plan.reserve
    : plan.stage
  const rows = []
  const pairs = plan.ties.filter((t) => !t.winner).map((t) => t.teams)
  const openings = cupBatch(config.atlas, stage, pairs, (row) => {
    rows.push({ ...row, day, stage: stage.replace("/", "-") })
    return row
  })
  return { id: "cup-" + stage.replace("/", "-"), rows, openings }
}

// Recompute from the previous committed release, exact locks and the entire
// matrix. Never persist provisional points or release one tie at a time.
export function cupRelease(season, previous, ref, games, day) {
  const { config, s } = season
  const next = nextCup(config, previous)
  assert.equal(day, previous.day + Number(!next.reserve))
  const seats = participants(next)
  const locks = s.days[day - 1]
  const entries = {},
    statements = {}
  if (!next.reserve)
    assert.deepEqual(Object.keys(locks).sort(), Object.keys(seats).sort())
  for (const [team, info] of Object.entries(seats)) {
    const t = locks[team]
    assert(t.started <= t.locked && t.locked <= ref.locked)
    // The original lock records the score at preparation, before reserves.
    if (!next.reserve) assert.deepEqual(t.cup, info)
    else {
      assert.equal(t.cup.stage, info.stage)
      assert.equal(t.cup.opponent, info.opponent)
    }
    entries[team] = t.selected
    if (!next.reserve) statements[team] = t.statement
  }
  const { id, rows, openings } = cupSchedule(config, next, day)
  assert.equal(ref.id, id)
  assert.deepEqual(
    ref.jobs,
    rows.map((row) => bind(season.plan.id, row, entries)),
  )
  assert.equal(games.length, rows.length)
  const ties = next.ties.map((t) => ({ ...t, score: [...t.score] }))
  for (const [i, g] of games.entries()) {
    const job = ref.jobs[i]
    for (const key of [
      "matchId",
      "bottom",
      "top",
      "stage",
      "arena",
      "first",
      "day",
    ])
      assert.equal(g[key], job[key])
    assert([null, g.bottom, g.top].includes(g.winner))
    const tie = ties[seats[g.bottom].tie - 1]
    tie.teams.forEach((team, j) => {
      tie.score[j] += points(g.winner, team)
    })
  }
  const cup = { ...next, ties }
  if (cup.stage !== "final-a") {
    for (const t of ties) {
      if (t.winner) continue
      const [a, b] = t.score
      if (a !== b) t.winner = t.teams[a > b ? 0 : 1]
      else if (cup.reserve === 2) {
        const [left, right] = t.teams
        t.winner =
          cup.seeds.indexOf(left) < cup.seeds.indexOf(right) ? left : right
        t.bySeed = true
      }
    }
    if (cup.stage === "final-b" && ties[0].winner) cup.champion = ties[0].winner
  }
  return {
    entries,
    data: {
      format: config.format,
      id,
      day,
      games,
      statements,
      openings,
      table: previous.table,
      decision: previous.decision,
      cup,
    },
  }
}
