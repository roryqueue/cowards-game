// Local v2.2.1 comparison, unranked. Keep raw Chronicles out of the repository.
import assert from "node:assert/strict"
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  admitPractice,
  executePractice,
  verifyPractice,
} from "../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import {
  cautiousSource,
  recklessSource,
} from "../../packages/persistence/src/seed.ts"
import { trainedStrategy } from "../../packages/persistence/src/soldier-training.ts"
import { ADVANCED_STRATEGY_DEFINITIONS } from "@cowards/persistence/advanced-strategies"
import { identity, schedule, digest, modes } from "./counterplay/schedule.mjs"
import { publicReplay } from "./counterplay/evidence.mjs"

const dir = ".strategy-lab/v4/training"
mkdirSync(dir, { recursive: true, mode: 0o700 })
const sources = {
  cautious: trainedStrategy("cautious"),
  reckless: trainedStrategy("reckless"),
  stone: cautiousSource,
  straight: recklessSource,
  vanguard: ADVANCED_STRATEGY_DEFINITIONS.find(
    (s) => s.id === "advanced:vanguard-pressure",
  ).source,
}
const hashes = Object.fromEntries(
  Object.entries(sources).map(([key, s]) => [key, digest(s)]),
)
const write = (file, bytes) =>
  writeFileSync(dir + "/" + file, bytes, { flag: "wx", mode: 0o600 })
const read = (file) => readFileSync(dir + "/" + file)
const exists = (file) => existsSync(dir + "/" + file)
if (!exists("sources.json")) {
  try {
    write("sources.json", JSON.stringify(hashes))
  } catch (error) {
    if (error.code !== "EEXIST") throw error
  }
}
assert.deepEqual(JSON.parse(read("sources.json")), hashes)
const rows = [
  ...schedule(
    [
      "cautious-reckless",
      "stone-straight",
      "reckless-straight",
      "cautious-stone",
      "reckless-stone",
      "cautious-straight",
    ],
    ["E"],
  ),
  ...schedule(["vanguard-straight", "vanguard-reckless"], ["A"]),
]
const cache = new Map()
function entrant(name, id) {
  const source = sources[name]
  if (!cache.has(name)) {
    const checked = validatePracticeSource({
      source,
      sourceFormat: "typescript",
      includePrivateArtifact: true,
    })
    assert(checked.ok, JSON.stringify(checked.validation?.errors))
    assert.equal(checked.sourceHash, hashes[name])
    cache.set(name, checked)
  }
  return { ...cache.get(name), source, id }
}
const mode = process.argv[2] ?? "run"
assert(["run", "report"].includes(mode))
// Workers partition the same frozen list. Reporting always checks all starts.
const lanes = Number(process.argv[3] ?? 1)
const lane = Number(process.argv[4] ?? 0)
assert(
  [1, 2].includes(lanes) && Number.isInteger(lane) && lane >= 0 && lane < lanes,
)
assert(mode === "run" || lanes === 1)
const selected = rows.filter((_, i) => i % lanes === lane)
const results = []
for (const row of selected) {
  const { key, bottom, top, arm, arena, a, b } = row
  const match = identity(row, { [modes[arm].orders]: hashes })
  if (mode === "run" && !exists(key + ".json")) {
    const strategies = {
      bottom: entrant(bottom, match.bottomStrategyRevisionId),
      top: entrant(top, match.topStrategyRevisionId),
    }
    const request = admitPractice({
      contractVersion: "local-workshop-v4",
      requestId: key,
      match,
      strategies,
    })
    assert.equal(
      request.match.initialInitiativePlayerId,
      row.slot.initialInitiativePlayerId,
    )
    write(key + ".json", JSON.stringify(match))
    try {
      const { chronicle } = executePractice(verifyPractice(request))
      write(key + ".gz", gzipSync(JSON.stringify(chronicle)))
    } catch (e) {
      write(key + ".error", String(e))
      console.error(key, "system failure", String(e))
    }
  }
  if (!exists(key + ".gz")) {
    console.error(key, exists(key + ".error") ? "system failure" : "missing")
    continue
  }
  assert.deepEqual(JSON.parse(read(key + ".json")), match)
  const c = JSON.parse(gunzipSync(read(key + ".gz")))
  assert.equal(c.reproducibility.matchId, match.matchId)
  assert.deepEqual(c.reproducibility.strategyRevisionIds, [
    match.bottomStrategyRevisionId,
    match.topStrategyRevisionId,
  ])
  assert.equal(c.reproducibility.seed, match.seed)
  assert.equal(c.reproducibility.arenaVariantId, match.arenaVariant.id)
  const events = c.events
  const outcome = events.at(-1).payload
  assert.equal(events.at(-1).type, "MATCH_ENDED")
  if (events.some((e) => e.type === "RUNTIME_VIOLATION")) {
    console.error(key, "player violation")
    continue
  }
  assert(["DRAW", "WIN"].includes(outcome.type))
  const replay = mode === "report" ? publicReplay(c) : null
  if (outcome.type === "WIN")
    assert(
      [match.bottomPlayerId, match.topPlayerId].includes(
        outcome.winnerPlayerId,
      ),
    )
  const winner =
    outcome.type === "DRAW"
      ? "draw"
      : outcome.winnerPlayerId === "player:duel:a"
        ? a
        : b
  const count = (type, reason) =>
    events.filter(
      (e) => e.type === type && (!reason || e.payload.reason === reason),
    ).length
  const stats = {
    key,
    a,
    b,
    arena,
    winner,
    walks: count("SOLDIER_FELL", "MOVED_OFF_BOARD"),
    pushes: count("PUSH_RESOLVED"),
    blocks: count("PUSH_BLOCKED") + count("MOVE_BLOCKED"),
    backstabs: count("SOLDIER_STONED", "BACKSTAB"),
    shoved: count("SOLDIER_FELL", "PUSHED_OFF_BOARD"),
    cleanup: count("SOLDIER_FELL", "NO_ADVANCE"),
    shrink: count("SOLDIER_FELL", "BOARD_CONTRACTION"),
  }
  for (const e of events) {
    if (!["SOLDIER_FELL", "MOVE_BLOCKED", "PUSH_RESOLVED"].includes(e.type))
      continue
    if (e.type === "SOLDIER_FELL" && e.payload.reason !== "MOVED_OFF_BOARD")
      continue
    assert(
      [match.bottomPlayerId, match.topPlayerId].includes(
        e.context.actingPlayerId,
      ),
    )

    const actor =
      e.context.actingPlayerId === match.bottomPlayerId ? bottom : top
    if (actor === "reckless" || actor === "cautious") {
      if (e.type === "PUSH_RESOLVED" && e.payload.pushedOffBoard) {
        assert.notEqual(
          e.payload.soldierId.split("-")[0],
          e.payload.targetSoldierId.split("-")[0],
          key,
        )
      }
      assert(
        ![
          "MOVED_OFF_BOARD",
          "IMMEDIATE_REVERSAL",
          "TERRAIN_STONE",
          "STONE_SOLDIER",
        ].includes(e.payload?.reason),
        key,
      )
    }
  }
  if (replay) {
    // A TURN can intentionally keep the same facing. Check whether
    // avoiding failed moves just substituted waiting in place.
    const holds = replay.timeline.filter(
      (event, index) =>
        event.type === "TURN_RESOLVED" &&
        event.payload.direction ===
          replay.states[index - 1].board.soldiers.find(
            (s) => s.id === event.payload.soldierId,
          )?.facing,
    )
    stats.holds = holds.length
    stats.actions = count("ACTION_EMITTED")
    // A quiet defender can be hidden by a busy opponent in joint totals.
    const first = (event) => event.context.actingPlayerId === "player:duel:a"
    stats.firstHolds = holds.filter((e) => first(events[e.sequence])).length
    stats.firstActions = events.filter(
      (e) => e.type === "ACTION_EMITTED" && first(e),
    ).length
    stats.advances = events.filter(
      (e) => e.type === "MOVE_ADVANCED" && e.payload.advanceCredit !== false,
    ).length
  }
  results.push(stats)
  console.log(JSON.stringify(stats))
}
assert.equal(results.length, selected.length, "Incomplete tournament")
if (mode === "report") {
  for (const group of Object.values(
    Object.groupBy(results, (r) => r.a + "-" + r.b),
  )) {
    const { a, b } = group[0]
    const tally = (rows) =>
      [a, "draw", b]
        .map((who) => rows.filter((r) => r.winner === who).length)
        .join("–")
    const sum = (key) => group.reduce((n, r) => n + r[key], 0)
    console.log(
      a,
      b,
      tally(group),
      "Smoke",
      tally(group.filter((r) => r.arena === "smoke")),
      "Standard Cross",
      tally(group.filter((r) => r.arena === "standard-cross")),
      Object.fromEntries(
        [
          "actions",
          "firstActions",
          "firstHolds",
          "advances",
          "holds",
          "walks",
          "pushes",
          "blocks",
          "backstabs",
          "shoved",
          "cleanup",
          "shrink",
        ].map((key) => [key, sum(key)]),
      ),
    )
  }
}
