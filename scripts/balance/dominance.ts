import assert from "node:assert/strict"
import { readMatrix } from "./analysis.js"
import {
  arenas,
  checkRivals,
  checkTargets,
  extended,
  field,
  newRivals,
  pinPairs,
  player,
  styles,
  wideField,
  wideGroups,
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

// Verify both bounds against every pure response, including members
// with zero weight. Linearity extends the bounds to all mixtures.
type Scores = Record<string, Record<string, number>>
function mixBounds(
  scores: Scores,
  focal: Record<string, number>,
  rivals: Record<string, number>,
) {
  const weighted = (
    weights: Record<string, number>,
    points: (key: string) => number,
  ) =>
    Object.entries(weights).reduce((sum, [key, n]) => sum + n * points(key), 0)
  const denominator = weighted(focal, () => 1)
  assert.equal(
    denominator,
    weighted(rivals, () => 1),
  )
  const lower = Math.min(
    ...Object.values(scores).map((row) => weighted(focal, (key) => row[key]!)),
  )
  const upper = Math.max(
    ...Object.keys(Object.values(scores)[0]!).map((member) =>
      weighted(rivals, (key) => scores[key]![member]!),
    ),
  )
  assert(Number.isFinite(lower) && Number.isFinite(upper) && lower <= upper)
  return {
    focal,
    rivals,
    denominator,
    lowerNumerator: lower,
    upperNumerator: upper,
  }
}

function subsets<K extends string>(keys: readonly K[], count: number): K[][] {
  if (!count) return [[]]
  return keys.flatMap((key, i) =>
    subsets(keys.slice(i + 1), count - 1).map((rest) => [key, ...rest]),
  )
}

function determinant(square: number[][]): number {
  if (!square.length) return 1
  return square[0]!.reduce(
    (total, entry, j) =>
      total +
      (j % 2 ? -1 : 1) *
        entry *
        determinant(
          square.slice(1).map((row) => row.filter((_, i) => i !== j)),
        ),
    0,
  )
}

// Equalize the selected rows. The signed minors of their differences
// give column weights without division. At most four columns and integer
// half-points keep these small determinants exact, even with draws.
function equalize(rows: number[][]) {
  const differences = rows
    .slice(1)
    .map((row) => row.map((x, i) => x - rows[0]![i]!))
  const weights = rows[0]!.map(
    (_, j) =>
      (j % 2 ? -1 : 1) *
      determinant(differences.map((row) => row.filter((_, i) => i !== j))),
  )
  if (weights.some((w) => w < 0) && weights.some((w) => w > 0)) return
  if (weights.some((w) => w !== 0)) return weights.map(Math.abs)
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

// Search square submatrices, allowing zero weights for degeneracy.
// Only accept a solution whose bounds coincide on the FULL matrix.
function solveMix(scores: Scores) {
  const all = Object.keys(Object.values(scores)[0]!)
  for (let size = 1; size <= all.length; size++) {
    for (const cols of subsets(all, size)) {
      for (const rows of subsets(Object.keys(scores), size)) {
        const matrix = rows.map((row) =>
          cols.map((col) => 2 * scores[row]![col]!),
        )
        const x = equalize(matrix)
        if (!x) continue
        const y = equalize(cols.map((_, i) => matrix.map((row) => row[i]!)))
        if (!y) continue
        // The two weight sums are equal (cofactor sums of transposed matrices).
        const divisor = [...x, ...y].reduce(gcd)
        const weights = (keys: string[], nums: number[]) =>
          Object.fromEntries(keys.map((key, i) => [key, nums[i]! / divisor]))
        const candidate = mixBounds(scores, weights(cols, x), weights(rows, y))
        if (candidate.lowerNumerator === candidate.upperNumerator)
          return candidate
      }
    }
  }
  throw new Error("No matching bounds for the payoff matrix")
}

// Keep the existing pin study's report format.
function asPinMix({ focal, ...bounds }: ReturnType<typeof mixBounds>) {
  return { filtered: focal, ...bounds }
}
function pinBounds(...args: Parameters<typeof mixBounds>) {
  return asPinMix(mixBounds(...args))
}
export function solvePinMix(scores: Scores) {
  return asPinMix(solveMix(scores))
}

// Each cell is the filtered Strategy's score across both initiative
// orders. Label the side from the counter's perspective, even for Relay.
export function analyzePinCounters(
  rows: unknown[],
  study: "pin-counters" | "pin-rivals" = "pin-counters",
) {
  const games = readMatrix(rows, study)
  function solutions(against: Scores) {
    const optimal = solvePinMix(against)
    if (study === "pin-counters") return { optimal }
    const newcomers = Object.fromEntries(
      newRivals.map((key) => [key, against[key]!]),
    )
    return { optimal, newRivalsOnly: solvePinMix(newcomers) }
  }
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
      return {
        arena: arena.name,
        side,
        against,
        bestFloor,
        mix,
        ...solutions(against),
      }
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
    return { arena: name, against, mix, ...solutions(against) }
  })
  return {
    matches: games.length,
    ...(study === "pin-rivals"
      ? {
          challengers: Object.fromEntries(
            newRivals.map((rival) => [
              rival,
              Object.fromEntries(
                pinPairs.map(([on]) => [on, series(games, [rival], [on])]),
              ),
            ]),
          ),
        }
      : {}),
    starts,
    byArena,
    deterministicChoices: pinPairs.length ** starts.length,
    bestGuaranteedPoints: starts.reduce((sum, s) => sum + s.bestFloor, 0),
  }
}

// Rows are rivals and columns are focal Strategies. Side always refers
// to the focal Strategy. Both initiative orders contribute to each cell.
function fieldScores(
  games: Match[],
  start: "all" | "arena" | "bottom" | "top",
  candidates: readonly Entrant[],
  opponents: readonly Policy[],
): Scores {
  const expected = { all: 8, arena: 4, bottom: 2, top: 2 }[start]
  return Object.fromEntries(
    opponents.map((rival) => [
      rival,
      Object.fromEntries(
        candidates
          .filter((k) => k !== rival)
          .map((key) => {
            const subset =
              start === "bottom" || start === "top"
                ? games.filter(
                    ({ trial }) =>
                      (trial.condition.bottomPlayerId === player(key)) ===
                      (start === "bottom"),
                  )
                : games
            const { wins, draws, losses } = series(subset, [key], [rival])
            assert.equal(wins + draws + losses, expected)
            return [key, wins + draws / 2]
          }),
      ),
    ]),
  )
}

// A rival may respond to the mixture but not to the draw. Exclude the
// entire focal group from the reply pool, even if a member gets zero weight.
function groupGuarantee(members: Entrant[], matrices: Record<string, Scores>) {
  let numerator = 0,
    denominator = 1
  const parts = Object.fromEntries(
    Object.entries(matrices).map(([label, table]) => {
      const scores = Object.fromEntries(
        Object.keys(table)
          .filter((k) => !members.some((member) => member === k))
          .map((rival) => [
            rival,
            Object.fromEntries(members.map((k) => [k, table[rival]![k]!])),
          ]),
      )
      const mix = solveMix(scores)
      // Add the exact scores in half-points, then reduce to Match points.
      numerator =
        numerator * mix.denominator + 2 * mix.lowerNumerator * denominator
      denominator *= mix.denominator
      return [label, mix] as const
    }),
  )
  const divisor = gcd(numerator, 2 * denominator)
  return {
    numerator: numerator / divisor,
    denominator: (2 * denominator) / divisor,
    parts,
  }
}

function wideMixtures(all: Match[], followUp = false) {
  const candidates = followUp ? checkTargets : wideField
  const opponents = followUp ? [...wideField, ...checkRivals] : wideField
  const pooled = { both: fieldScores(all, "all", candidates, opponents) }
  const byArena: Record<string, Scores> = {},
    bySide: Record<string, Scores> = {}
  for (const arena of arenas) {
    const here = all.filter(({ trial }) => trial.arena === arena)
    byArena[arena.name] = fieldScores(here, "arena", candidates, opponents)
    for (const side of ["bottom", "top"] as const)
      bySide[arena.name + "/" + side] = fieldScores(
        here,
        side,
        candidates,
        opponents,
      )
  }
  const groups = [...subsets(candidates, 2), ...subsets(candidates, 3)].map(
    (members) => {
      const name = Object.entries(wideGroups).find(([, keys]) =>
        keys.every((k) => members.includes(k)),
      )?.[0]
      return {
        members,
        name,
        fixed: groupGuarantee(members, pooled),
        arena: groupGuarantee(members, byArena),
        side: groupGuarantee(members, bySide),
      }
    },
  )
  return groups
}

// The extra rivals did not face the whole field. Only report mixtures
// whose members have complete results against all three of them.
export function analyzeWideCheck(rows: unknown[]) {
  const games = readMatrix(rows, "wide-check")
  return { matches: games.length, groups: wideMixtures(games, true) }
}

export function analyzeField(
  rows: unknown[],
  study: "field" | "extended" | "wide" = "field",
) {
  const all = readMatrix(rows, study)
  const roster =
    study === "field" ? field : study === "extended" ? extended : wideField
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
    ...(study === "wide" ? { groups: wideMixtures(all) } : {}),
  }
}
