import assert from "node:assert/strict"
import { BOTTOM_STARTING_POSITIONS } from "@cowards/spec"
import {
  defenders,
  player,
  probes,
  pursuers,
  schedule,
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
export function readMatrix(rows: unknown[]) {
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

export function tally(entries: Entry[]) {
  const count = (v: Observation["result"]) =>
    entries.filter((e) => e.row.result === v).length
  const wins = count("W"),
    draws = count("D"),
    losses = count("L")
  const totals = (side: "a" | "b") =>
    Object.fromEntries(
      keys.map((k) => [k, entries.reduce((n, { row }) => n + row[side][k], 0)]),
    )
  return {
    wins,
    draws,
    losses,
    points: wins + draws / 2,
    a: totals("a"),
    b: totals("b"),
  }
}

const position = ({ b, arena, condition }: Trial) =>
  [b, arena.id, condition.suffix].join("/")
export function paired(entries: Entry[]) {
  const approach = new Map(
    entries
      .filter((e) => e.trial.a === "approach")
      .map((e) => [position(e.trial), e.row]),
  )
  const changes = entries
    .filter((e) => e.trial.a === "separate")
    .map(({ trial, row }) => {
      const other = approach.get(position(trial))
      assert(other, "Incomplete comparison")
      return outcomes[row.result] - outcomes[other.result]
    })
  assert.equal(changes.length, approach.size)
  return {
    better: changes.filter((x) => x > 0).length,
    same: changes.filter((x) => x === 0).length,
    worse: changes.filter((x) => x < 0).length,
    pointDelta: changes.reduce((n, x) => n + x, 0),
  }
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

export function analyze(rows: unknown[]) {
  const all = readMatrix(rows)
  const starter = all.filter(
    (e) => e.trial.a === defenders[0] || e.trial.a === defenders[1],
  )
  const matched = all.filter(
    (e) => e.trial.a === probes[0] || e.trial.a === probes[1],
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
    starter: split(starter),
    policies: by(all, (t) => t.a, split),
    matchups: by(all, (t) => [t.a, t.b, arena(t)].join("/")),
    separateMinusApproach: {
      total: paired(matched),
      arena: by(matched, arena, paired),
      side: by(matched, side, paired),
      initiative: by(matched, order, paired),
      opponent: by(matched, opponent, paired),
      opponentsByStyle: by(
        matched,
        (t) =>
          t.b === pursuers[0] || t.b === pursuers[1] ? "pursuit" : "defense",
        paired,
      ),
    },
  }
}
