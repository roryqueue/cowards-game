import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { causes } from "../execute.ts"
import { pocketEntries } from "./pockets.mjs"
import { passage } from "./passage.mjs"
import { laneChange } from "./lanes.mjs"
import { decisions, metrics } from "../counterplay/evidence.mjs"
import { digest } from "../counterplay/schedule.mjs"
import {
  dir,
  groups,
  hashes,
  turns,
  trackPassage,
  original,
  orders,
  setups,
  stemFor,
  study,
  followup,
  checkControls,
} from "./design.mjs"

checkControls()
const verifyWall = trackPassage ? (await import("./verify.mjs")).verify : null
function wallStats(replay, calls, routes, row) {
  const { crossed, through, sealedAt } = passage(replay)
  const first = [...crossed.values()]
  assert.deepEqual(
    [...crossed].filter(([, v]) => v.phase === 1).map(([id, v]) => [id, v.x]),
    [...routes],
  )
  const tail =
    sealedAt === null ? 0 : calls.filter((c) => c.seq > sealedAt).length
  // A closed crossing can still leave opponents together in one half.
  const quiet =
    tail > 0 &&
    !replay.projection.events.some(
      (e) =>
        e.sequence > sealedAt &&
        (e.type === "PUSH_RESOLVED" ||
          (e.type === "SOLDIER_STONED" && e.payload.reason === "BACKSTAB")),
    )
  return {
    ...(turns ? turningStats(replay, row, crossed) : {}),
    midlinePushes: calls.filter(
      (c) => c.effect === "PUSH_RESOLVED" && (c.toY === 5 || c.toY === 6),
    ).length,
    midlineBackstabs: replay.projection.events.filter((e) => {
      if (e.type !== "SOLDIER_STONED" || e.payload.reason !== "BACKSTAB")
        return false
      const { position } = replay.states[e.sequence].board.soldiers.find(
        (s) => s.id === e.payload.soldierId,
      )
      return position.y === 5 || position.y === 6
    }).length,
    firstPhaseCrossed: routes.size,
    firstPhaseEmpty: Number(!routes.size),
    noCrossing: Number(!crossed.size),
    bothCrossed: Number(new Set(first.map((v) => v.blue)).size === 2),
    through: through.size,
    bothThrough: Number(
      new Set([...through].map((id) => id.startsWith("bottom"))).size === 2,
    ),
    noThrough: Number(!through.size),
    sealed: Number(tail > 0),
    sealedActions: tail,
    quietSeals: Number(quiet),
    quietSealedActions: quiet ? tail : 0,
  }
}
function turningStats(replay, row, crossed) {
  const entries = pocketEntries(replay)
  const stats = {
    pocketStarts: Number(entries.length > 0),
    pocketAdvances: entries.filter((e) => !e.pushed).length,
    pushedIntoPocket: entries.filter((e) => e.pushed).length,
  }
  if (row.a !== "latch") return stats
  const ours = (id) => id.startsWith(row.bottom === "latch" ? "bottom" : "top")
  const ids = new Set(row.setup.soldiers.map((s) => s.id).filter(ours))
  const events = replay.projection.events
  const own = causes(events, ids)
  const lastChange = events.findLast((e) =>
    [
      "CONTRACTION_RESOLVED",
      "SOLDIER_FELL",
      "SOLDIER_STONED",
      "ACTION_EMITTED",
    ].includes(e.type),
  )
  const guardKills = events.filter((e) => {
    if (
      e.type !== "SOLDIER_STONED" ||
      e.payload.reason !== "BACKSTAB" ||
      ours(e.payload.soldierId)
    )
      return false
    const { position } = replay.states[e.sequence].board.soldiers.find(
      (s) => s.id === e.payload.soldierId,
    )
    return position.y === (row.bottom === "latch" ? 7 : 4)
  }).length
  assert.equal(
    own.active,
    replay.states
      .at(-1)
      .board.soldiers.filter((s) => ours(s.id) && s.status === "ACTIVE").length,
  )
  return {
    ...stats,
    latchPushes: own.pushes,
    guardKills,
    latchBackstabLoss: own.backstab,
    latchNoAdvance: own.noAdvance,
    latchContraction: own.contraction,
    latchPushedOff: own.pushed,
    latchCrossings: [...crossed.keys()].filter(ours).length,
    latchSurvivors: own.active,
    contractionWins: Number(
      events.at(-1).payload.winnerPlayerId ===
        row.slot[row.bottom === "latch" ? "bottomPlayerId" : "topPlayerId"] &&
        (lastChange?.type === "CONTRACTION_RESOLVED" ||
          lastChange?.payload.reason === "BOARD_CONTRACTION"),
    ),
  }
}
const read = (file) => JSON.parse(readFileSync(file))
const attempts = [],
  complete = []
const start = Number(readFileSync(dir + "/start"))
let end = start
function median(values) {
  if (!values.length) return null
  values.sort((a, b) => a - b)
  const mid = (values.length - 1) / 2
  return (values[Math.floor(mid)] + values[Math.ceil(mid)]) / 2
}
function inspect(row) {
  const { key, match, setup, slot } = row
  const stem = stemFor(row)
  const record = { key, matchId: match.matchId, reused: row.reused }
  attempts.push(record)
  if (!existsSync(stem + ".json")) {
    record.status = "missing"
    return
  }
  const reservation = read(stem + ".json")
  assert.deepEqual(reservation.match, match)
  assert.equal(reservation.setupHash, setup.hash)
  if (existsSync(stem + ".json.error")) {
    record.status = "system"
    return
  }
  const status = existsSync(stem + ".violation") ? "violation" : "ok"
  if (!existsSync(stem + "." + status)) {
    record.status = "unfinished"
    return
  }
  const { hash, violations, end: done } = read(stem + "." + status)
  if (!row.reused) end = Math.max(end, done)
  const raw = gunzipSync(readFileSync(stem + ".gz"))
  assert.equal(hash, digest(raw))
  const c = JSON.parse(raw)
  assert.equal(c.reproducibility.matchId, match.matchId)
  assert.equal(
    violations,
    c.events.filter((e) => e.type === "RUNTIME_VIOLATION").length,
  )
  Object.assign(record, { status, hash, violations })
  if (violations) return
  const o = c.events.at(-1).payload
  assert(["WIN", "DRAW"].includes(o.type))
  const result =
    o.type === "DRAW" ? "D" : o.winnerPlayerId === "player:duel:a" ? "W" : "L"
  record.result = result
  const calls = decisions(c, row)
  const { pushes, blocked, backstab, noAdvance, contraction } = metrics(
    c,
    calls,
  )
  let repeats = 0,
    failed = 0,
    holds = 0,
    edgeLoss = 0
  const prior = new Map(),
    routes = new Map(),
    switches = new Set(),
    exits = new Set(),
    unchanged = new Set()
  for (const d of calls) {
    const last = prior.get(d.soldier)
    if (["MOVE_BLOCKED", "PUSH_BLOCKED"].includes(d.effect)) {
      failed++
      if (
        last &&
        last.phase === d.phase &&
        last.round === d.round &&
        last.cycle + 1 === d.cycle &&
        last.x === d.x &&
        last.y === d.y &&
        last.direction === d.direction &&
        ["MOVE_BLOCKED", "PUSH_BLOCKED"].includes(last.effect)
      )
        repeats++
    }
    prior.set(d.soldier, d)
    if (d.type === "TURN" && d.direction === d.facing) {
      holds++
      unchanged.add(d.seq)
    }
    if (d.phase !== 1 || !["MOVE_ADVANCED", "PUSH_RESOLVED"].includes(d.effect))
      continue
    // Only the acting Soldier counts. A sideways Push can open a route for
    // the pusher, but a displaced target did not choose to switch lanes.
    if (laneChange(d.phase, d.x, d.y, d.toX)) switches.add(d.soldier)
    if (
      !routes.has(d.soldier) &&
      (d.soldier.startsWith("bottom")
        ? d.y === 6 && d.toY === 5
        : d.y === 5 && d.toY === 6)
    )
      routes.set(d.soldier, d.x)
  }
  // Count uninterrupted same-facing choices across both sides. A loss or
  // contraction also changes the visible board between Actions.
  let run = 0,
    longest = 0
  for (const e of c.events) {
    if (unchanged.has(e.sequence)) longest = Math.max(longest, ++run)
    else if (
      [
        "ACTION_EMITTED",
        "SOLDIER_STONED",
        "SOLDIER_FELL",
        "CONTRACTION_RESOLVED",
      ].includes(e.type)
    )
      run = 0
    if (!["SOLDIER_STONED", "SOLDIER_FELL"].includes(e.type)) continue
    const { soldierId, reason } = e.payload
    if (
      !exits.has(soldierId) &&
      reason === "BOARD_CONTRACTION" &&
      e.context.phaseNumber === 1 &&
      /[18]$/.test(soldierId)
    )
      edgeLoss++
    exits.add(soldierId)
  }
  // Discount long chains against a single target. Count each ordered
  // pusher and target once per Match, including any friendly Pushes.
  const pushPairs = new Set(
    c.events
      .filter((e) => e.type === "PUSH_RESOLVED")
      .map(({ payload: p }) => p.soldierId + "/" + p.targetSoldierId),
  )
  const first = calls.findIndex((d) => d.contact) + 1
  const xs = [...routes.values()]
  // Use the same bands for every setup. The two newly opened routes
  // occupy columns that the original fixed center/outside metric omitted.
  const widened = {
    inner: xs.filter((x) => x === 4 || x === 7).length,
    outer: xs.filter((x) => x === 3 || x === 8).length,
    innerStarts: Number(xs.some((x) => x === 4 || x === 7)),
    outerStarts: Number(xs.some((x) => x === 3 || x === 8)),
    bothRoutes: Number(
      xs.some((x) => x >= 4 && x <= 7) && xs.some((x) => x < 4 || x > 7),
    ),
    fourthContraction: Number(
      c.events.some(
        (e) => e.type === "CONTRACTION_RESOLVED" && e.context.phaseNumber === 4,
      ),
    ),
  }
  return {
    result,
    first,
    longest,
    stats: {
      ...(followup ? widened : {}),
      ...(verifyWall
        ? wallStats(verifyWall(row, raw).replay, calls, routes, row)
        : {}),
      ...(study === "flanks"
        ? {
            switches: switches.size,
            switchStarts: Number(switches.size > 0),
          }
        : {}),
      bottom: Number(o.winnerPlayerId === slot.bottomPlayerId),
      initiative: Number(o.winnerPlayerId === slot.initialInitiativePlayerId),
      draws: Number(result === "D"),
      pushes,
      pushPairs: pushPairs.size,
      blocked,
      backstab,
      noAdvance,
      contraction,
      edgeLoss,
      failed,
      repeats,
      holds,
      calls: calls.length,
      center: xs.filter((x) => x === 5 || x === 6).length,
      outside: xs.filter((x) => x <= 2 || x >= 9).length,
    },
    trace: calls.map((d) => d.stamp),
    key,
  }
}
for (const group of groups) {
  const matches = group.map(inspect)
  if (matches.every(Boolean)) complete.push(matches)
}
function summarize(sample) {
  const summary = {}
  for (const [i, s] of setups.entries()) {
    const games = sample.map((g) => g[i])
    if (!games.length) break
    const stats = Object.fromEntries(
      Object.keys(games[0].stats).map((k) => [
        k,
        games.reduce((sum, g) => sum + g.stats[k], 0),
      ]),
    )
    const contacts = games.map((g) => g.first).filter(Boolean)
    const series = {}
    for (const { key, result } of games) {
      const [a, b, n] = key.split("-")
      const line = (series[a + "-" + b] ??= Array(4).fill("·"))
      line[n] = result
    }
    summary[s.key] = {
      ...stats,
      contactStarts: contacts.length,
      median: median(contacts),
      ...(followup
        ? { medianLongestHold: median(games.map((g) => g.longest)) }
        : {}),
      series: Object.fromEntries(
        Object.entries(series).map(([k, v]) => [k, v.join("")]),
      ),
    }
  }
  const comparisons = {}
  for (const [i, j] of turns
    ? [[0, 1]]
    : [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], ...(followup ? [[1, 2]] : [])]) {
    let changed = 0,
      reversals = 0,
      morePairs = 0,
      fewerNoAdvance = 0,
      different = 0
    for (const group of sample) {
      const a = group[i],
        b = group[j]
      if (b.stats.pushPairs > a.stats.pushPairs) morePairs++
      if (b.stats.noAdvance < a.stats.noAdvance) fewerNoAdvance++
      if (a.result !== b.result) {
        changed++
        if (![a.result, b.result].includes("D")) reversals++
      }
      if (
        a.trace.length !== b.trace.length ||
        a.trace.some((t, k) => t !== b.trace[k])
      )
        different++
    }
    comparisons[setups[i].key + " to " + setups[j].key] = {
      different,
      changed,
      reversals,
      ...(followup ? { morePairs, fewerNoAdvance } : {}),
    }
  }
  return { completeGroups: sample.length, summary, comparisons }
}
const challenger = (g) => g[0].key.startsWith("latch-")
const analysis = turns
  ? {
      originalField: summarize(complete.filter((g) => !challenger(g))),
      latch: summarize(complete.filter(challenger)),
    }
  : summarize(complete)
const repeats = []
for (const a of attempts) {
  const file = dir + "/" + a.key + ".identical"
  if (!existsSync(file)) continue
  const check = read(file)
  assert.equal(a.hash, check.hash)
  repeats.push(a.key)
  end = Math.max(end, check.end)
}
const counts = {}
for (const a of attempts) counts[a.status] = (counts[a.status] ?? 0) + 1
const reused = new Set(
  groups
    .flat()
    .filter((r) => r.reused)
    .map((r) => r.setup.key),
)
const results = {
  counts,
  ...(followup
    ? {
        reused: [...reused],
        newLayouts: setups.map((s) => s.key).filter((k) => !reused.has(k)),
        newStarts: attempts.filter((a) => !a.reused && a.status !== "missing")
          .length,
      }
    : {}),
  completeGroups: complete.length,
  repeats,
  elapsedSeconds: Math.ceil((end - start) / 1000),
  ...analysis,
}
console.log(JSON.stringify(results, null, 2))
const manifest = {
  ...results,
  hashes,
  orders,
  visibility: "stone-cover-v1",
  starts: original.starts,
  setupHashes: Object.fromEntries(setups.map((s) => [s.key, s.hash])),
  columns: [
    "key",
    "matchId",
    "status",
    "result",
    "violations",
    "chronicleSha256",
  ],
  attempts: attempts.map((a) => [
    a.key,
    a.matchId,
    a.status,
    a.result,
    a.violations,
    a.hash,
  ]),
}
writeFileSync(dir + "/results.json", JSON.stringify(manifest, null, 2) + "\n")
