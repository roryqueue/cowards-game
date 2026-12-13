import assert from "node:assert/strict"
import { readMatrix } from "./analysis.js"
import {
  arenas,
  extended,
  field,
  pinPairs,
  player,
  styles,
  type Entrant,
  type Policy,
} from "./design.js"

type Series = { wins: number; draws: number; losses: number }
type Match = ReturnType<typeof readMatrix>[number]

function series(
  games: Match[],
  own: readonly Policy[],
  opponents: readonly Policy[],
): Series {
  const score = { wins: 0, draws: 0, losses: 0 }
  for (const { trial, row } of games) {
    const fromA = own.some((k) => k === trial.a)
    if (!fromA && !own.some((k) => k === trial.b)) continue
    if (!opponents.some((k) => k === (fromA ? trial.b : trial.a))) continue
    if (row.result === "D") score.draws++
    else if ((row.result === "W") === fromA) score.wins++
    else score.losses++
  }
  return score
}

function matrix(games: Match[], groups: Record<string, readonly Entrant[]>) {
  const rows = Object.entries(groups)
  return Object.fromEntries(
    rows.map(([name, members]) => {
      const others = rows.filter(([key]) => name !== key)
      const against = Object.fromEntries(
        others.map(
          ([key, opponents]) =>
            [key, series(games, members, opponents)] as const,
        ),
      )
      const counters = Object.keys(against).filter(
        (k) => against[k]!.losses > against[k]!.wins,
      )
      const ties = Object.keys(against).filter(
        (k) => against[k]!.losses === against[k]!.wins,
      )
      return [
        name,
        {
          total: series(
            games,
            members,
            others.flatMap(([, members]) => members),
          ),
          against,
          counters,
          ties,
          beatsAll: !counters.length && !ties.length,
        },
      ] as const
    }),
  )
}

// For a fixed probability p of choosing the first member, each opponent's
// expected win margin is a line. Their minimum peaks at an endpoint or
// an intersection. Compare small integer fractions exactly, including ties.
export function bestMix(
  lines: { opponent: string; first: number; second: number }[],
) {
  assert(lines.length > 0)
  const candidates = [
    [0, 1],
    [1, 1],
  ] as [number, number][]
  const slope = (line: (typeof lines)[number]) => line.first - line.second
  for (const [i, a] of lines.entries()) {
    for (const b of lines.slice(i + 1)) {
      const n = b.second - a.second
      const d = slope(a) - slope(b)
      if (n * d > 0 && Math.abs(n) < Math.abs(d))
        candidates.push([Math.abs(n), Math.abs(d)])
    }
  }
  const results = candidates.map(([n, d]) => {
    const margins = lines.map((line) => line.second * d + slope(line) * n)
    const worst = Math.min(...margins)
    return {
      firstWeight: n,
      secondWeight: d - n,
      denominator: d,
      minimumNetWinsNumerator: worst,
      worstOpponents: lines
        .filter((_, i) => margins[i] === worst)
        .map((l) => l.opponent),
      avoidsLoss: worst >= 0,
      beatsAll: worst > 0,
    }
  })
  return results.reduce((best, next) =>
    next.minimumNetWinsNumerator * best.denominator >
    best.minimumNetWinsNumerator * next.denominator
      ? next
      : best,
  )
}

function summarize(games: Match[], roster: readonly Entrant[]) {
  const strategies = matrix(
    games,
    Object.fromEntries(roster.map((k) => [k, [k]])),
  )
  const net = (key: Entrant, opponent: Entrant) => {
    const { wins, losses } = strategies[key]!.against[opponent]!
    return wins - losses
  }
  const mixtures = Object.fromEntries(
    Object.entries(styles).map(([name, [a, b]]) => {
      const outside = roster.filter((k) => k !== a && k !== b)
      const mix = bestMix(
        outside.map((opponent) => ({
          opponent,
          first: net(a, opponent),
          second: net(b, opponent),
        })),
      )
      return [name, { first: a, second: b, ...mix }] as const
    }),
  )
  return { strategies, styles: matrix(games, styles), mixtures }
}

function worstSeries(key: Entrant, against: Record<string, Series>) {
  const pairs = Object.entries(against)
  const floor = Math.min(...pairs.map(([, s]) => s.wins - s.losses))
  const opponents = pairs
    .filter(([, s]) => s.wins - s.losses === floor)
    .map(([k]) => k)
  return { key, floor, opponents }
}

// A choice uses the arena and own starting side only. The counter uses
// the opposite side on the same board, keeping BOTH initiative orders.
function sideChoices(games: Match[], roster: readonly Entrant[]) {
  const starts = arenas.flatMap((arena) =>
    ["bottom", "top"].map((side) => {
      const choices = roster.map((key) => {
        const startsHere = games.filter(
          ({ trial: t }) =>
            t.arena === arena &&
            (t.a === key || t.b === key) &&
            (t.condition.bottomPlayerId === player(key)) ===
              (side === "bottom"),
        )
        const against = Object.fromEntries(
          roster
            .filter((k) => k !== key)
            .map((k) => [k, series(startsHere, [key], [k])] as const),
        )
        return worstSeries(key, against)
      })
      return { arena: arena.name, side, choices }
    }),
  )
  // Count assignments by their worst net wins. This combines independent
  // responses per start, without ever assuming a score for a mirror.
  let floors = [0]
  for (const { choices } of starts)
    floors = floors.flatMap((n) => choices.map((c) => n + c.floor))
  const counts: Record<string, number> = {}
  for (const n of floors) counts[n] = (counts[n] ?? 0) + 1
  return {
    choices: floors.length,
    starts,
    countsByMinimumNetWins: counts,
    everyChoiceHasCounter: floors.every((n) => n < 0),
  }
}

// Both players may precommit to a different revision on each arena.
// A counter can pick the worst distinct opponent independently on each
// board. The best achievable floor is therefore the sum of the best
// single-board floors. No unplayed mirror result is needed.
function arenaChoices(
  splits: Record<string, ReturnType<typeof summarize>>,
  roster: readonly Entrant[],
) {
  let bestFloor = 0
  const byArena = Object.fromEntries(
    Object.entries(splits).map(([name, split]) => {
      const choices = roster.map((key) =>
        worstSeries(key, split.strategies[key]!.against),
      )
      const best = Math.max(...choices.map((c) => c.floor))
      bestFloor += best
      return [name, { choices, best }] as const
    }),
  )
  // Even the mixing weights may depend on the arena. The opponent can
  // respond to the weights, but cannot see which member is drawn.
  const styleFloors = Object.fromEntries(
    Object.keys(styles).map((name) => {
      let numerator = 0,
        denominator = 1
      for (const split of Object.values(splits)) {
        const mix = split.mixtures[name]!
        numerator =
          numerator * mix.denominator +
          mix.minimumNetWinsNumerator * denominator
        denominator *= mix.denominator
      }
      return [
        name,
        {
          minimumNetWinsNumerator: numerator,
          denominator,
          everyMixHasCounter: numerator < 0,
        },
      ] as const
    }),
  )
  return {
    choices: roster.length ** Object.keys(splits).length,
    byArena,
    bestFloor,
    styleFloors,
    everyChoiceHasCounter: bestFloor < 0,
  }
}

// These weights were found after play. Verify each side of the bound
// against every pure response. Linearity extends it to all mixtures.
type Scores = Record<string, Record<string, number>>
function pinBounds(
  scores: Scores,
  filtered: Record<string, number>,
  rivals: Record<string, number>,
) {
  const weighted = (
    weights: Record<string, number>,
    points: (key: string) => number,
  ) =>
    Object.entries(weights).reduce((sum, [key, n]) => sum + n * points(key), 0)
  const denominator = weighted(filtered, () => 1)
  assert.equal(
    denominator,
    weighted(rivals, () => 1),
  )
  const lower = Math.min(
    ...Object.values(scores).map((row) =>
      weighted(filtered, (key) => row[key]!),
    ),
  )
  const upper = Math.max(
    ...pinPairs.map(([on]) => weighted(rivals, (key) => scores[key]![on]!)),
  )
  assert(Number.isFinite(lower) && Number.isFinite(upper) && lower <= upper)
  return {
    filtered,
    rivals,
    denominator,
    lowerNumerator: lower,
    upperNumerator: upper,
  }
}

// Each cell is the filtered Strategy's score across both initiative
// orders. Label the side from the counter's perspective, even for Relay.
export function analyzePinCounters(rows: unknown[]) {
  const games = readMatrix(rows, "pin-counters")
  const starts = arenas.flatMap((arena) => {
    const here = games.filter(({ trial }) => trial.arena === arena)
    const rivals = new Set(
      here.map(({ trial: t }) => (t.b === "relay" ? t.a : t.b)),
    )
    const smoke = arena.name === "Smoke"
    return ["bottom", "top"].map((side) => {
      const against: Scores = Object.fromEntries(
        Array.from(rivals, (rival) => {
          const matches = here.filter(
            ({ trial: t }) =>
              (t.a === rival || t.b === rival) &&
              (t.condition.bottomPlayerId === player(rival)) ===
                (side === "bottom"),
          )
          const points = Object.fromEntries(
            pinPairs.map(([on]) => {
              const { wins, draws, losses } = series(matches, [on], [rival])
              assert.equal(wins + draws + losses, 2)
              return [on, wins + draws / 2]
            }),
          )
          return [rival, points]
        }),
      )
      const bestFloor = Math.max(
        ...pinPairs.map(([on]) =>
          Math.min(...Object.values(against).map((row) => row[on]!)),
        ),
      )
      const mix = smoke
        ? side === "bottom"
          ? pinBounds(
              against,
              { "citadel-pin": 6, "flanker-pin": 2, "press-pin": 2, relay: 1 },
              { scout: 3, warden: 2, flanker: 6 },
            )
          : pinBounds(
              against,
              { "citadel-pin": 2, "flanker-pin": 2, "press-pin": 1 },
              { anchor: 1, scout: 2, flanker: 2 },
            )
        : side === "bottom"
          ? pinBounds(
              against,
              { "flanker-pin": 1, relay: 1 },
              { scout: 1, pincer: 1 },
            )
          : pinBounds(against, { "flanker-pin": 1, relay: 1 }, { scout: 2 })
      return { arena: arena.name, side, against, bestFloor, mix }
    })
  })
  const byArena = arenas.map(({ name }) => {
    const [bottom, top] = starts.filter((s) => s.arena === name)
    assert(bottom && top)
    const against: Scores = Object.fromEntries(
      Object.entries(bottom.against).map(([k, row]) => [
        k,
        Object.fromEntries(
          pinPairs.map(([on]) => [on, row[on]! + top.against[k]![on]!]),
        ),
      ]),
    )
    const mix =
      name === "Smoke"
        ? pinBounds(
            against,
            { "citadel-pin": 1, "flanker-pin": 1 },
            { scout: 1, flanker: 1 },
          )
        : pinBounds(
            against,
            { "flanker-pin": 1, relay: 2 },
            { scout: 1, harrier: 2 },
          )
    return { arena: name, against, mix }
  })
  return {
    matches: games.length,
    starts,
    byArena,
    deterministicChoices: pinPairs.length ** starts.length,
    bestGuaranteedPoints: starts.reduce((sum, s) => sum + s.bestFloor, 0),
  }
}

export function analyzeField(
  rows: unknown[],
  study: "field" | "extended" = "field",
) {
  const all = readMatrix(rows, study)
  const roster = study === "field" ? field : extended
  const arena = Object.fromEntries(
    arenas.map(
      (a) =>
        [
          a.name,
          summarize(
            all.filter(({ trial }) => trial.arena === a),
            roster,
          ),
        ] as const,
    ),
  )
  return {
    matches: all.length,
    total: summarize(all, roster),
    arena,
    arenaChoices: arenaChoices(arena, roster),
    sideChoices: sideChoices(all, roster),
  }
}
