import assert from "node:assert/strict"
import { BOTTOM_STARTING_POSITIONS } from "@cowards/spec"
import {
  challengers,
  contactProbes,
  crossChallengers,
  defenders,
  isolated,
  pinPairs,
  player,
  probes,
  pursuers,
  relayVariants,
  sentinels,
  studySchedule,
  type Policy,
  type Trial,
} from "./design.js"
import { revision, type execute } from "./execute.js"

type Observation = ReturnType<typeof execute>
type Metrics = Observation["a"]
const outcomes = { W: 1, D: 0.5, L: 0 }
const keys: (keyof Metrics)[] = [
  "active",
  "backstab",
  "noAdvance",
  "chosenStone",
  "contraction",
  "pushed",
  "other",
  "advances",
  "pushes",
]
const hashes = new Map<Policy, string>()
function hash(key: Policy) {
  if (!hashes.has(key)) hashes.set(key, revision(key).sourceHash)
  return hashes.get(key)
}

function metrics(input: unknown) {
  assert(input && typeof input === "object")
  const data = input as Metrics
  for (const key of keys)
    assert(
      Number.isSafeInteger(data[key]) && data[key] >= 0,
      "Invalid event count",
    )
  assert.equal(
    data.active +
      data.backstab +
      data.noAdvance +
      data.chosenStone +
      data.contraction +
      data.pushed +
      data.other,
    BOTTOM_STARTING_POSITIONS.length,
    "Unaccounted Soldier",
  )
  assert(data.pushes <= data.advances)
}

// Never infer a payoff from a missing job, an incomplete group or reruns.
// Bind each result to the same roster, side, initiative and geometry.
export function readMatrix(rows: unknown[], study = "pilot") {
  const schedule = studySchedule(study)
  const cleanRun = [
    "field",
    "extended",
    "wide",
    "wide-check",
    "counter",
    "cross",
    "pins",
    "pin-counters",
    "pin-rivals",
    "side",
    "switch",
    "isolation",
  ].includes(study)
  const byId = new Map<string, Observation>()
  for (const raw of rows) {
    assert(raw && typeof raw === "object")
    const row = raw as Observation
    assert(
      typeof row.id === "string" && !byId.has(row.id),
      "Duplicate or invalid position",
    )
    assert(!("missing" in row), "Missing Match: " + row.id)
    assert(["W", "D", "L"].includes(row.result), "Invalid outcome")
    assert(Number.isSafeInteger(row.violations) && row.violations >= 0)
    metrics(row.a)
    metrics(row.b)
    if (cleanRun)
      assert.equal(row.violations, 0, "Runtime violation: " + row.id)
    if (study === "recovery" || study === "isolation") {
      const stats = row.recovery
      assert(stats, "Missing displacement counts")
      const { outward, recovered, lost, pending } = stats
      assert(
        [outward, recovered, lost, pending].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) &&
          outward === recovered + lost + pending &&
          outward <= row.a.pushes &&
          recovered <= row.b.advances &&
          lost <= BOTTOM_STARTING_POSITIONS.length - row.b.active &&
          pending <= row.b.active,
        "Inconsistent displacement counts",
      )
    }
    if (
      (cleanRun || study === "challenge" || study === "recovery") &&
      row.center !== null
    ) {
      const counts = row.center
      assert(
        counts &&
          [counts.a, counts.b].every(
            (n) =>
              Number.isSafeInteger(n) &&
              n >= 0 &&
              n <= BOTTOM_STARTING_POSITIONS.length,
          ),
        "Invalid Phase 2 center counts",
      )
    }
    if (study === "contact") {
      const obs = row.observations
      assert(obs, "Missing observation counts")
      const counts = [obs.adjacent, obs.distant, obs.unseen]
      assert(
        counts.every((n) => Number.isSafeInteger(n) && n >= 0),
        "Invalid observation count",
      )
      assert(
        row.a.advances <= obs.adjacent + obs.distant + obs.unseen,
        "More Advances than decisions",
      )
      assert(
        row.a.pushes <= obs.adjacent,
        "More Pushes than adjacent decisions",
      )
    }
    // The terminal 2×2 board also uses remaining ACTIVE counts.
    assert.equal(
      row.result,
      row.a.active === row.b.active
        ? "D"
        : row.a.active > row.b.active
          ? "W"
          : "L",
      "Outcome disagrees with survivors",
    )
    byId.set(row.id, row)
  }
  assert.equal(byId.size, schedule.length, "Incomplete or extra positions")
  return schedule.map((trial) => {
    const row = byId.get(trial.id)
    assert(
      row && row.conditionId === trial.condition.conditionId,
      "Mismatched condition",
    )
    assert.equal(row.hashA, hash(trial.a), "Changed revision A")
    assert.equal(row.hashB, hash(trial.b), "Changed revision B")
    return { trial, row }
  })
}
type Entry = ReturnType<typeof readMatrix>[number]

export function tally(entries: Entry[], reverse = false) {
  const count = (v: Observation["result"]) =>
    entries.filter((e) => e.row.result === v).length
  const wins = count(reverse ? "L" : "W"),
    draws = count("D"),
    losses = count(reverse ? "W" : "L")
  const totals = (side: "a" | "b") =>
    Object.fromEntries(
      keys.map((k) => [k, entries.reduce((n, { row }) => n + row[side][k], 0)]),
    )
  const observations = { adjacent: 0, distant: 0, unseen: 0 }
  const center = { matches: 0, a: 0, b: 0 }
  for (const { row } of entries) {
    if (row.center) {
      center.matches++
      center.a += reverse ? row.center.b : row.center.a
      center.b += reverse ? row.center.a : row.center.b
    }
    if (!row.observations) continue
    observations.adjacent += row.observations.adjacent
    observations.distant += row.observations.distant
    observations.unseen += row.observations.unseen
  }
  return {
    wins,
    draws,
    losses,
    points: wins + draws / 2,
    ...(entries[0]?.row.observations ? { observations } : {}),
    ...(entries[0]?.row.center !== undefined ? { center } : {}),
    a: totals(reverse ? "b" : "a"),
    b: totals(reverse ? "a" : "b"),
  }
}

function pointChanges(
  entries: Entry[],
  [candidate, baseline]: readonly [Policy, Policy],
  side: "a" | "b" = "a",
) {
  const position = (t: Trial) =>
    [side === "a" ? t.b : t.a, t.arena.id, t.condition.suffix].join("/")
  const reference = new Map(
    entries
      .filter((e) => e.trial[side] === baseline)
      .map((e) => [position(e.trial), e.row]),
  )
  const changes = entries
    .filter((e) => e.trial[side] === candidate)
    .map(({ trial, row }) => {
      const other = reference.get(position(trial))
      assert(other, "Incomplete comparison")
      // Stored outcomes always describe entrant A.
      const delta = outcomes[row.result] - outcomes[other.result]
      return side === "a" ? delta : -delta
    })
  assert.equal(changes.length, reference.size)
  return changes
}

function summarizeChanges(changes: number[]) {
  return {
    better: changes.filter((x) => x > 0).length,
    same: changes.filter((x) => x === 0).length,
    worse: changes.filter((x) => x < 0).length,
    pointDelta: changes.reduce((n, x) => n + x, 0),
  }
}

function paired(...args: Parameters<typeof pointChanges>) {
  return summarizeChanges(pointChanges(...args))
}

function by(
  entries: Entry[],
  key: (trial: Trial) => string,
  summary: (items: Entry[]) => unknown = tally,
) {
  const groups = new Map<string, Entry[]>()
  for (const item of entries) {
    const label = key(item.trial)
    const group = groups.get(label) ?? []
    group.push(item)
    groups.set(label, group)
  }
  return Object.fromEntries(
    [...groups].map(([label, items]) => [label, summary(items)]),
  )
}

// Each challenger pair was played once. Show both perspectives, reversing
// the score and both sets of counts together when the focal player was B.
export function analyzeChallenge(rows: unknown[]) {
  const all = readMatrix(rows, "challenge")
  const sentinel = all.filter(({ trial }) => trial.b === "sentinel")
  const arena = (t: Trial) => t.arena.name
  const fromB = (items: Entry[]) => tally(items, true)
  return {
    matches: all.length,
    matchesWithViolations: all
      .filter((e) => e.row.violations > 0)
      .map((e) => e.trial.id),
    sentinel: {
      total: fromB(sentinel),
      arena: by(sentinel, arena, fromB),
      opponent: by(sentinel, (t) => t.a, fromB),
      side: by(
        sentinel,
        (t) =>
          t.condition.bottomPlayerId === player("sentinel") ? "bottom" : "top",
        fromB,
      ),
      initiative: by(
        sentinel,
        (t) =>
          t.condition.initialInitiativePlayerId === player("sentinel")
            ? "first"
            : "second",
        fromB,
      ),
    },
    challengers: Object.fromEntries(
      challengers.map((key) => {
        const games = all.filter(({ trial: t }) => t.a === key || t.b === key)
        const opponent = (t: Trial) => (t.a === key ? t.b : t.a)
        return [
          key,
          by(games, opponent, (items) => {
            const reverse = items[0]!.trial.b === key
            return {
              total: tally(items, reverse),
              arena: by(items, arena, (group) => tally(group, reverse)),
            }
          }),
        ]
      }),
    ),
  }
}

function summarizeSentinel(items: Entry[], key: Policy) {
  const games = items.filter((e) => e.trial.b === key)
  const recovery = { outward: 0, recovered: 0, lost: 0, pending: 0 }
  for (const { row } of games) {
    const counts = row.recovery!
    recovery.outward += counts.outward
    recovery.recovered += counts.recovered
    recovery.lost += counts.lost
    recovery.pending += counts.pending
  }
  return { ...tally(games, true), recovery }
}

export function analyzeIsolation(rows: unknown[]) {
  const all = readMatrix(rows, "isolation")
  const [original, combined] = sentinels
  const [priority, movement] = isolated
  function compare(items: Entry[]) {
    const arm = (key: Policy) => ({
      ...summarizeSentinel(items, key),
      change: paired(items, [key, original], "b"),
    })
    const priorityOnly = arm(priority)
    const movementOnly = arm(movement)
    const both = arm(combined)
    return {
      original: summarizeSentinel(items, original),
      priorityOnly,
      movementOnly,
      both,
      interactionPoints:
        both.change.pointDelta -
        priorityOnly.change.pointDelta -
        movementOnly.change.pointDelta,
    }
  }
  return {
    matches: all.length,
    total: compare(all),
    arena: by(all, (t) => t.arena.name, compare),
    starts: by(
      all,
      (t) => [t.arena.name, t.condition.suffix].join("/"),
      compare,
    ),
  }
}

export function analyzeCross(rows: unknown[]) {
  const all = readMatrix(rows, "cross")
  const [original, open] = relayVariants
  function compare(items: Entry[]) {
    const fromB = (key: Policy) =>
      tally(
        items.filter((e) => e.trial.b === key),
        true,
      )
    return {
      relay: fromB(original),
      open: fromB(open),
      openMinusRelay: paired(items, [open, original], "b"),
    }
  }
  return {
    matches: all.length,
    total: compare(all),
    roster: by(
      all,
      (t) => (crossChallengers.some((k) => k === t.a) ? "new" : "original"),
      compare,
    ),
    opponent: by(all, (t) => t.a, compare),
    start: by(
      all,
      (t) =>
        [
          t.condition.bottomPlayerId === player(t.b) ? "bottom" : "top",
          t.condition.initialInitiativePlayerId === player(t.b)
            ? "first"
            : "second",
        ].join("-"),
      compare,
    ),
  }
}

export function analyzePins(rows: unknown[]) {
  const all = readMatrix(rows, "pins")
  // Relay is the prior example, in slot B. Keep it out of the test of
  // whether the tactic transfers to independently written Strategies.
  function split(games: Entry[], side: "a" | "b") {
    const reverse = side === "b"
    const opponent = (t: Trial) => (reverse ? t.a : t.b)
    const compare = (items: Entry[]) => {
      const arm = (index: 0 | 1) =>
        tally(
          items.filter(({ trial }) =>
            pinPairs.some((pair) => pair[index] === trial[side]),
          ),
          reverse,
        )
      return {
        filtered: arm(0),
        open: arm(1),
        change: summarizeChanges(
          pinPairs.flatMap((pair) => pointChanges(items, pair, side)),
        ),
      }
    }
    return {
      total: compare(games),
      arena: by(games, (t) => t.arena.name, compare),
      opponent: by(games, opponent, compare),
      matchup: by(games, (t) => [opponent(t), t.arena.name].join("/"), compare),
      start: by(
        games,
        (t) =>
          [
            t.condition.bottomPlayerId === player(t[side]) ? "bottom" : "top",
            t.condition.initialInitiativePlayerId === player(t[side])
              ? "first"
              : "second",
          ].join("-"),
        compare,
      ),
    }
  }
  const reference = (t: Trial) => relayVariants.some((key) => key === t.b)
  const transfer = all.filter(({ trial }) => !reference(trial))
  return {
    matches: all.length,
    transfer: split(transfer, "a"),
    strategy: by(
      transfer,
      (t) => pinPairs.find((pair) => pair.some((key) => key === t.a))![1],
      (items) => split(items, "a"),
    ),
    relay: split(
      all.filter(({ trial }) => reference(trial)),
      "b",
    ),
  }
}

export function analyzeCounter(
  rows: unknown[],
  study: "counter" | "switch" | "side" = "counter",
) {
  const all = readMatrix(rows, study)
  const fromB = (games: Entry[]) => tally(games, true)
  return {
    matches: all.length,
    opponent: by(
      all,
      (t) => t.a,
      (games) => ({
        strategy: games[0]!.trial.b,
        total: fromB(games),
        arena: by(games, (t) => t.arena.name, fromB),
      }),
    ),
  }
}

export function analyzeRecovery(rows: unknown[]) {
  const all = readMatrix(rows, "recovery")
  const [original, revision] = sentinels
  const compare = (items: Entry[]) => ({
    original: summarizeSentinel(items, original),
    v2: summarizeSentinel(items, revision),
    change: paired(items, [revision, original], "b"),
  })
  return {
    matches: all.length,
    matchesWithViolations: all
      .filter((e) => e.row.violations > 0)
      .map((e) => e.trial.id),
    total: compare(all),
    opponent: by(all, (t) => t.a, compare),
    arena: by(all, (t) => t.arena.name, compare),
    side: by(
      all,
      (t) => (t.condition.bottomPlayerId === player(t.b) ? "bottom" : "top"),
      compare,
    ),
    initiative: by(
      all,
      (t) =>
        t.condition.initialInitiativePlayerId === player(t.b)
          ? "first"
          : "second",
      compare,
    ),
  }
}

export function analyze(rows: unknown[], study = "pilot") {
  assert(study === "pilot" || study === "contact", "Expected pilot or contact")
  const all = readMatrix(rows, study)
  const variants = study === "contact" ? contactProbes : probes
  const compare = (items: Entry[]) => paired(items, variants)
  const starter = all.filter(
    (e) => e.trial.a === defenders[0] || e.trial.a === defenders[1],
  )
  const matched = all.filter(
    (e) => e.trial.a === variants[0] || e.trial.a === variants[1],
  )
  const arena = (t: Trial) => t.arena.name
  const side = (t: Trial) =>
    t.condition.bottomPlayerId === player(t.a) ? "bottom" : "top"
  const order = (t: Trial) =>
    t.condition.initialInitiativePlayerId === player(t.a) ? "first" : "second"
  const opponent = (t: Trial) => t.b
  const split = (items: Entry[]) => ({
    total: tally(items),
    arena: by(items, arena),
    side: by(items, side),
    initiative: by(items, order),
    opponent: by(items, opponent),
    condition: by(items, (t) => t.condition.suffix),
  })
  const violations = all.filter((e) => e.row.violations > 0)
  return {
    matches: all.length,
    matchesWithViolations: violations.map((e) => e.trial.id),
    ...(starter.length ? { starter: split(starter) } : {}),
    policies: by(all, (t) => t.a, split),
    matchups: by(all, (t) => [t.a, t.b, arena(t)].join("/")),
    separateMinusApproach: {
      total: compare(matched),
      arena: by(matched, arena, compare),
      side: by(matched, side, compare),
      initiative: by(matched, order, compare),
      opponent: by(matched, opponent, compare),
      opponentsByStyle: by(
        matched,
        (t) =>
          t.b === pursuers[0] || t.b === pursuers[1] ? "pursuit" : "defense",
        compare,
      ),
    },
  }
}
