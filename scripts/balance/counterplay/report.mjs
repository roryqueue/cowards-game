// Keep detailed event probes under the ignored research directory. Export
// only the schedule, revision hashes, terminal results and replay digests.
import assert from "node:assert/strict"
import { writeFileSync } from "node:fs"
import { identity } from "./schedule.mjs"
import { dir, schedule, modes } from "./study.mjs"
import {
  evidence,
  decisions,
  metrics,
  revisions,
  publicReplay,
} from "./evidence.mjs"

const hashes = revisions()
const rows = schedule()
const groups = new Map(),
  attempts = [],
  probes = [],
  differences = []
const arms = Object.keys(modes)
let versions
const trace = (d) => [
  d.seq,
  d.role,
  d.soldier,
  d.phase,
  d.round,
  d.cycle,
  d.x,
  d.y,
  d.type,
  d.direction,
  d.effect,
  d.landing,
]
for (const row of rows) {
  const { status, c, hash, result, violations } = evidence(row, hashes)
  const { key, arm, group } = row
  const id = identity(row, hashes).matchId
  attempts.push([
    key,
    id,
    status,
    result ?? null,
    violations ?? null,
    hash ?? null,
  ])
  if (!c) continue
  versions ??= c.reproducibility.versions
  assert.deepEqual(versions, c.reproducibility.versions)
  if (process.argv.includes("--verify")) publicReplay(c)
  if (status !== "ok") continue
  const actions = decisions(c, row)
  const stats = metrics(c, actions)
  const winner = result === "D" ? null : result === "W" ? row.a : row.b
  const series = groups.get(group) ?? {}
  series[arm] = {
    ...row,
    stats,
    result,
    winner,
    actions: actions.map((d) => ({
      stamp: d.stamp,
      brief: trace(d),
      contact: d.contact,
      repeatBlock: d.repeatBlock,
    })),
  }
  groups.set(group, series)
  for (const d of actions)
    if (
      d.rearAfterReveal ||
      d.screen ||
      d.type === "TURN_TO_STONE" ||
      d.landing === "UNKNOWN" ||
      d.reveal
    )
      probes.push([key, d.reveal, d.rearAfterReveal, d.screen, ...trace(d)])
}

const complete = [...groups.values()].filter((g) => arms.every((a) => g[a]))
const sum = (games, field) => games.reduce((s, g) => s + g.stats[field], 0)
const count = (games, fn) => games.filter(fn).length
const outcomes = (games) => games.map((g) => g.result).join("")
const names = Object.keys(hashes["json-v1"])
const table = {}
for (const a of arms) {
  const games = complete.map((g) => g[a])
  if (!games.length) continue
  const tally = (games) => ({
    n: games.length,
    draw: count(games, (g) => !g.winner),
    bottom: count(games, (g) => g.winner === g.bottom),
    first: count(
      games,
      (g) => g.winner === (g.slot.ordinal % 2 === 0 ? g.a : g.b),
    ),
    ...Object.fromEntries(
      names.map((n) => [n, count(games, (g) => g.winner === n)]),
    ),
  })
  const split = (fn) =>
    Object.fromEntries(
      [...new Set(games.map(fn))].map((k) => [
        k,
        tally(games.filter((g) => fn(g) === k)),
      ]),
    )
  const scoutByOpponent = {}
  for (const opponent of ["pincer", "local"]) {
    const series = games.filter((g) => g.a === "scout" && g.b === opponent)
    const calls = series.flatMap((g) =>
      g.actions.filter((d) => d.brief[1] === "scout"),
    )
    scoutByOpponent[opponent] = {
      results: outcomes(series),
      blind: count(calls, (d) => d.brief[11] === "UNKNOWN"),
      blocked: count(calls, (d) => d.brief[10] === "PUSH_BLOCKED"),
      repeats: count(calls, (d) => d.repeatBlock),
    }
  }
  table[a] = {
    scoutByOpponent,
    ...tally(games),
    ...Object.fromEntries(
      Object.keys(games[0].stats).map((k) => [k, sum(games, k)]),
    ),
    arena: split((g) => g.arena),
    start: split((g) => g.slot.ordinal),
    matchups: Object.fromEntries(
      [...new Set(rows.map((g) => g.a + "-" + g.b))].map((pair) => [
        pair,
        outcomes(games.filter((g) => g.a + "-" + g.b === pair)),
      ]),
    ),
    styles: Object.fromEntries(
      names.map((n) => {
        const taken = games.filter((g) => g.a === n || g.b === n)
        const acts = taken.flatMap((g) =>
          g.actions.filter((d) => d.brief[1] === n),
        )
        return [
          n,
          {
            n: taken.length,
            draw: tally(taken).draw,
            wins: tally(taken)[n],
            actions: acts.length,
            contact: count(acts, (d) => d.contact),
            blind: count(acts, (d) => d.brief[11] === "UNKNOWN"),
            blocked: count(acts, (d) => d.brief[10] === "PUSH_BLOCKED"),
            repeatBlock: count(acts, (d) => d.repeatBlock),
          },
        ]
      }),
    ),
  }
}
const contrasts = {}
for (const pair of [
  "AD",
  "BE",
  "CF",
  "AB",
  "BC",
  "AC",
  "DE",
  "EF",
  "DF",
  "AF",
]) {
  if (!arms.includes(pair[0]) || !arms.includes(pair[1])) continue
  let changed = 0,
    reversed = 0,
    different = 0
  for (const series of complete) {
    const left = series[pair[0]],
      right = series[pair[1]]
    if (left.result !== right.result) {
      changed++
      if (left.winner && right.winner) reversed++
    }
    const i = left.actions.findIndex(
      (d, j) => d.stamp !== right.actions[j]?.stamp,
    )
    if (i < 0) {
      assert.equal(left.actions.length, right.actions.length)
      assert.equal(left.result, right.result)
      continue
    }
    different++
    const l = left.actions[i].brief,
      r = right.actions[i].brief
    assert.deepEqual(l.slice(0, 8), r.slice(0, 8))
    differences.push([
      pair,
      left.group,
      left.result + right.result,
      ...l,
      ...r.slice(8),
    ])
  }
  contrasts[pair] = { n: complete.length, different, changed, reversed }
}
const save = (file, value) =>
  writeFileSync(
    dir + "/" + file + ".json",
    JSON.stringify(value, null, 2) + "\n",
  )
save("summary", { table, contrasts })
save("differences", differences)
save("probes", probes)
const manifest = {
  modes,
  versions,
  hashes,
  starts: rows
    .filter((r) => r.arm === arms[0])
    .slice(0, 4)
    .map((r) => r.slot),
  columns: [
    "setting-pair-arena-start",
    "matchId",
    "status",
    "firstNamedResult",
    "violations",
    "chronicleSha256",
  ],
  attempts,
}
save("manifest", manifest)
console.log({
  completed: attempts.filter((x) => x[2] === "ok").length,
  excluded: attempts
    .filter((x) => ["violation", "system"].includes(x[2]))
    .map((x) => x[0]),
  groups: complete.length,
})
console.table(
  Object.fromEntries(
    arms.map((a) => {
      const { arena, start, styles, matchups, scoutByOpponent, ...rest } =
        table[a] ?? {}
      return [a, rest]
    }),
  ),
)
console.table(contrasts)
