// Aggregate only groups with all five verified records. Do not count system
// failures or runtime violations as outcomes, or include unmatched starts.
import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import {
  schedule,
  modes,
  dir,
} from "./scripts/balance/counterplay/schedule.mjs"

const arms = "DGEHF"
const rows = schedule(undefined, [...arms])
const read = (path) => JSON.parse(readFileSync(path))
const pairings = ["DG", "DE", "DH", "DF", "GE", "GH", "EF", "HF"]
const differences = [],
  entries = [],
  missing = []
const totals = {},
  contrasts = {},
  games = []
const count = (a, p) => a.filter(p).length
const sum = (a, field) => a.reduce((s, g) => s + g.stats[field], 0)
function compare(left, right, pair, group) {
  const a = left.trace,
    b = right.trace
  const same = left.result === right.result
  const stat = (contrasts[pair] ??= {
    different: 0,
    changed: 0,
    reversed: 0,
    newBlock: 0,
    declinedPush: 0,
  })
  const i = a.findIndex((x, j) => x.stamp !== b[j]?.stamp)
  if (i < 0) {
    assert.equal(a.length, b.length)
    assert(same)
    return
  }
  const l = a[i],
    r = b[i]
  assert.equal(l.board, r.board, group)
  assert.equal(l.seq, r.seq)
  assert.equal(l.role, r.role)
  stat.different++
  if (!same) stat.changed++
  if (!same && left.result !== "D" && right.result !== "D") stat.reversed++
  if (r.effect === "PUSH_BLOCKED" && l.effect !== "PUSH_BLOCKED")
    stat.newBlock++
  if (l.effect === "PUSH_RESOLVED" && r.action.startsWith("TURN "))
    stat.declinedPush++
  differences.push({
    pair,
    group,
    seq: l.seq,
    role: l.role,
    results: left.result + right.result,
    actions: [l.action, r.action],
    effects: [l.effect, r.effect],
    hiddenEnemies: [l.hidden, r.hidden],
  })
}
for (const [group, starts] of Object.entries(
  Object.groupBy(rows, (r) => r.group),
)) {
  const path = (r) => "audit/" + r.key + ".json"
  if (starts.some((r) => !existsSync(path(r)))) {
    missing.push(group)
    continue
  }
  const records = {}
  for (const row of starts) {
    const { entry, stats, trace } = read(path(row))
    assert.equal(entry[0], row.key)
    assert.equal(entry[2], "ok")
    // Count repeat sightings once per actor and public board within each Match.
    // Also collapse multiple sightings within the same Activation.
    const looks = trace.filter((t) => t.reveal)
    stats.distinctBoards = new Set(
      looks.map((t) => t.board + "/" + t.stamp.split("/")[2]),
    ).size
    stats.activationsWithLooks = new Set(
      looks.map((t) => t.stamp.split("/")[0]),
    ).size
    const game = { ...row, result: entry[3], stats }
    games.push(game)
    records[row.arm] = { result: entry[3], trace }
    if ("GH".includes(row.arm)) entries.push(entry)
  }
  for (const pair of pairings)
    compare(records[pair[0]], records[pair[1]], pair, group)
}
const n = games.length / 5
assert(n > 0)
const frozen = read(".planning/v1.43-manifest.json")
const settings = Object.fromEntries([...arms].map((a) => [a, modes[a]]))
for (const arm of arms) {
  const series = games.filter((g) => g.arm === arm)
  const winners = series.map((g) =>
    g.result === "D" ? "draw" : g.result === "W" ? g.a : g.b,
  )
  const stats = Object.fromEntries(
    Object.keys(series[0].stats).map((k) => [k, sum(series, k)]),
  )
  const matchup = Object.fromEntries(
    Object.entries(Object.groupBy(series, (g) => g.a + "-" + g.b)).map(
      ([pair, starts]) => [pair, starts.map((g) => g.result).join("")],
    ),
  )
  const sides = Object.fromEntries(
    Object.entries(Object.groupBy(series, (g) => g.arena)).map(
      ([arena, starts]) => [
        arena,
        {
          bottom: count(
            starts,
            (g) => g.result === (g.a === g.bottom ? "W" : "L"),
          ),
          first: count(
            starts,
            (g) => g.result === (g.slot.ordinal % 2 === 0 ? "W" : "L"),
          ),
          draws: count(starts, (g) => g.result === "D"),
        },
      ],
    ),
  )
  totals[arm] = {
    ...stats,
    withBlocks: count(series, (g) => g.stats.blocked > 0),
    looksByPair: Object.fromEntries(
      Object.keys(matchup).map((pair) => [
        pair,
        sum(
          series.filter((g) => g.a + "-" + g.b === pair),
          "enemyRevealed",
        ),
      ]),
    ),
    wins: Object.fromEntries(
      ["scout", "local", "pincer", "haven", "draw"].map((s) => [
        s,
        count(winners, (w) => w === s),
      ]),
    ),
    matchup,
    sides,
  }
}
console.log("Complete starts", n, "Missing", missing.length)
console.table(
  Object.fromEntries(
    [...arms].map((a) => {
      const t = totals[a]
      return [
        a,
        {
          calls: t.decisions,
          obscured: t.obscured,
          hiddenEnemy: t.enemyHidden,
          looks: t.enemyRevealed,
          push: t.pushes,
          blocked: t.blocked,
          repeats: t.repeatBlock,
          backstab: t.backstab,
          contact: t.contact,
          ...t.wins,
        },
      ]
    }),
  ),
)
console.table(contrasts)
if (n === 48) {
  const manifest = read(dir + "/manifest.json")
  assert.deepEqual(manifest.attempts, entries)
  assert.deepEqual(manifest.hashes, frozen.hashes)
  assert.deepEqual(manifest.versions, frozen.versions)
  assert.deepEqual(manifest.starts, frozen.starts)
  assert.deepEqual(manifest.modes, { G: modes.G, H: modes.H })
}
writeFileSync(
  "summary.json",
  JSON.stringify({ n, missing, settings, totals, contrasts }, null, 2) + "\n",
)
writeFileSync("differences.json", JSON.stringify(differences))
