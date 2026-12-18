import { catalog as atlasCatalog } from "./atlas/commit.mjs"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  INITIAL_BOUNDS,
  CANONICAL_ARENA_CATALOG_V1_37 as catalog,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  deriveArenaSemanticGeometryHashV137,
  duelSlot,
  localRevisionModifiers,
} from "@cowards/spec"

export const hash = (data) => createHash("sha256").update(data).digest("hex")
export const digest = (data) => hash(JSON.stringify(data))
export const format = "championship-v1"
export const rules = {
  ...CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD.tuple,
  activation: "required-v1",
  settings: localRevisionModifiers(
    "structured-v1",
    "stone-cover-v1",
    "relative-v1",
    "author-v1",
  ),
  language: "typescript",
}
export const revision = (season, team, sourceHash) => ({
  id:
    "strategy-revision:workshop:typescript:" +
    rules.settings +
    digest([season, team, sourceHash]),
  sourceHash,
})
export const slug = (s) =>
  typeof s === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(s)
const smoke = catalog.arenas.find((a) => a.id === "arena:smoke:v1")
export const practice = {
  id: smoke.id,
  name: smoke.name,
  initialBounds: smoke.initialBounds,
  terrainStones: [],
  formation: "line",
  terrain: "open",
  geometry: smoke.semanticGeometryHash,
}

// Disposable geometry only. No invitations, accounts or reserved Atlas assets.
export function fixture(count = 12, days = 12) {
  assert(
    Number.isInteger(count) &&
      count <= 16 &&
      count >= (days === 2 ? 2 : 8) &&
      [2, 10, 12].includes(days),
  )
  const teams = Array.from({ length: count }, (_, i) => ({
    id: "team-" + (i + 1),
    model: "fixture-" + (i + 1),
  }))
  const boards = Array.from({ length: days + 2 }, (_, i) => {
    const points = [
      { x: 3, y: 3 },
      { x: 8, y: 8 },
      { x: 7, y: 4 },
      { x: 4, y: 7 },
      { x: 1 + (i % 10), y: 1 + Math.floor(i / 10) },
    ]
    const end = points.at(-1)
    points.push({ x: 11 - end.x, y: 11 - end.y })
    return {
      name: "Fixture " + (i + 1),
      terrain: "posts",
      formation: "line",
      terrainStones: points.sort((a, b) => a.y - b.y || a.x - b.x),
    }
  })
  return {
    format,
    rehearsal: days === 2,
    teams,
    days,
    cutoff: count >= 12 ? 8 : count >= 8 ? 4 : 1,
    regular: boards.slice(0, days),
    reserves: boards.slice(days),
  }
}

export function configuration(input) {
  const {
    teams,
    days = 12,
    openingMinutes = 30,
    cutoff,
    regular,
    reserves,
    rehearsal = false,
  } = input
  assert(input.format === format && typeof rehearsal === "boolean")
  assert(
    Array.isArray(teams) &&
      teams.length <= 16 &&
      teams.length >= (rehearsal ? 2 : 8),
  )
  assert(rehearsal ? days === 2 : [10, 12].includes(days))
  assert(
    Number.isInteger(openingMinutes) &&
      openingMinutes >= 25 &&
      openingMinutes <= 30,
  )
  const { edition } = input
  if (edition !== undefined) {
    assert(
      input.atlas &&
        edition &&
        Number.isSafeInteger(edition.year) &&
        edition.year >= 2026 &&
        edition.year <= 9999 &&
        Number.isSafeInteger(edition.number) &&
        edition.number > 0,
    )
    assert.deepEqual(Object.keys(edition).sort(), ["number", "year"])
    assert([4, 8].includes(cutoff) && cutoff <= teams.length)
    if (!rehearsal && [8, 12, 16].includes(teams.length))
      assert.equal(cutoff, teams.length === 8 ? 4 : 8)
  } else
    assert(Number.isInteger(cutoff) && cutoff >= 1 && cutoff < teams.length)
  const roster = teams.map(({ id, model }) => {
    assert(
      slug(id) &&
        typeof model === "string" &&
        /^[a-z0-9][a-z0-9._:/ -]{0,95}$/i.test(model) &&
        model.trim() === model,
    )
    return { id, model }
  })
  for (const key of ["id", "model"])
    assert.equal(
      new Set(roster.map((t) => t[key].toLowerCase())).size,
      teams.length,
      "Duplicate entrant",
    )
  if (input.atlas) {
    assert(!regular && !reserves)
    const config = {
      format,
      rules,
      roster,
      days,
      openingMinutes,
      cutoff,
      rehearsal,
      ...(edition ? { edition } : {}),
      practice,
    }
    return { ...config, ...atlasCatalog(input.atlas, config) }
  }
  assert(
    Array.isArray(regular) &&
      regular.length === days &&
      Array.isArray(reserves) &&
      reserves.length > 0,
  )
  const seen = new Set(catalog.arenas.map((a) => a.semanticGeometryHash))
  const boards = [...regular, ...reserves].map(
    ({ name, terrain, formation, terrainStones }, i) => {
      assert(
        typeof name === "string" &&
          /^[A-Za-z0-9 -]{1,48}$/.test(name) &&
          slug(terrain) &&
          formation === "line",
      )
      assert(
        Array.isArray(terrainStones) &&
          terrainStones.every((p) => Object.keys(p).length === 2),
      )
      const geometry = deriveArenaSemanticGeometryHashV137({
        initialBounds: INITIAL_BOUNDS,
        terrainStones,
        arenaOwnedSetup: {},
      })
      assert(!seen.has(geometry), "Reused board")
      assert(
        terrainStones.every(({ y }) => y > 0 && y < 11) &&
          (i !== 0 || terrainStones.length >= 6),
        "Keep starting rows clear and change the opener",
      )
      seen.add(geometry)
      return {
        id: "arena:fixture-" + (i + 1) + ":v1",
        name,
        terrain,
        formation,
        terrainStones,
        geometry,
        initialBounds: INITIAL_BOUNDS,
      }
    },
  )
  return {
    format,
    rules,
    roster,
    days,
    openingMinutes,
    cutoff,
    rehearsal,
    practice,
    regular: boards.slice(0, days),
    reserves: boards.slice(days),
  }
}

export function matrix(teams, board, stage, day) {
  const rows = []
  for (const [i, a] of teams.entries())
    for (const b of teams.slice(i + 1)) {
      assert(a !== b)
      for (let ordinal = 0; ordinal < 4; ordinal++) {
        const slot = duelSlot(ordinal)
        const who = (p) => (p === "player:duel:a" ? a : b)
        rows.push({
          stage,
          day,
          arena: board.id,
          geometry: board.geometry,
          ordinal,
          bottom: who(slot.bottomPlayerId),
          top: who(slot.topPlayerId),
          first: who(slot.initialInitiativePlayerId),
          seed: slot.seed,
        })
      }
    }
  return rows
}
export function schedule(config) {
  const teams = config.roster.map((t) => t.id)
  return [
    matrix(teams, config.practice, "exhibition", 1),
    ...config.regular.map((b, i) => matrix(teams, b, "league", i + 1)),
  ]
}

export function bind(season, row, entries) {
  const bottomRevision = entries[row.bottom],
    topRevision = entries[row.top]
  assert(bottomRevision && topRevision && bottomRevision.id !== topRevision.id)
  const identity = { season, rules, ...row, bottomRevision, topRevision }
  const key = digest(identity)
  const uuid = key
    .slice(0, 32)
    .replace(/^(.{8})(....)(....)(....)(.*)$/, "$1-$2-$3-$4-$5")
  return {
    ...identity,
    key,
    matchId:
      "match:match-set:workshop:practice:duel-v1:" + uuid + ":" + row.ordinal,
  }
}
export function points(winner, team) {
  return winner === null ? 1 : winner === team ? 3 : 0
}
export function standings(teams, games) {
  const rows = new Map(
    teams.map((team) => [
      team,
      { team, points: 0, wins: 0, draws: 0, losses: 0, head: 0 },
    ]),
  )
  const seen = new Set()
  for (const g of games) {
    assert(
      g.bottom !== g.top &&
        [null, g.bottom, g.top].includes(g.winner) &&
        !seen.has(g.matchId) &&
        g.matchId,
      "Invalid or duplicate result",
    )
    seen.add(g.matchId)
    for (const team of [g.bottom, g.top]) {
      const r = rows.get(team)
      r.points += points(g.winner, team)
      r[g.winner === null ? "draws" : g.winner === team ? "wins" : "losses"]++
    }
  }
  for (const { bottom, top, winner } of games)
    if (rows.get(bottom).points === rows.get(top).points)
      for (const team of [bottom, top])
        rows.get(team).head += points(winner, team)
  const compare = (a, b) =>
    b.points - a.points || b.head - a.head || b.wins - a.wins
  const table = [...rows.values()].sort(compare)
  table.forEach(
    (r, i) =>
      (r.place =
        i && compare(r, table[i - 1]) === 0 ? table[i - 1].place : i + 1),
  )
  return table
}

// Each reserve splits only the highest consequential shared place. Never
// change the points, head-to-head totals or wins in the league table.
export function resolution(table, cutoff, series = [], capacity = 0) {
  let groups = Object.values(Object.groupBy(table, (r) => r.place)).map(
    (g) => ({ place: g[0].place, teams: g.map((r) => r.team) }),
  )
  const required = () =>
    groups.find(
      (g) =>
        g.teams.length > 1 &&
        (g.place === 1 ||
          (g.place <= cutoff && g.place + g.teams.length - 1 > cutoff)),
    )
  for (const results of series) {
    const group = required()
    assert(
      group &&
        results.length === 2 * group.teams.length * (group.teams.length - 1),
    )
    const split = Object.values(
      Object.groupBy(standings(group.teams, results), (r) => r.place),
    )
    groups.splice(
      groups.indexOf(group),
      1,
      ...split.map((g) => ({
        place: group.place + g[0].place - 1,
        teams: g.map((r) => r.team),
      })),
    )
  }
  const next = required() ?? null
  return {
    groups,
    next,
    exhausted: !!next && series.length >= capacity,
    unresolvedSeeding: groups.filter(
      (g) => g.place <= cutoff && g.teams.length > 1,
    ),
  }
}
