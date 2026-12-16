import { practiceEvidence, authorPacket } from "./feedback.mjs"
// Local tests use a disposable directory and the already-installed Docker images.
// None of these tests launches a Match.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  cpSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { digest } from "../balance/counterplay/schedule.mjs"
import {
  brief,
  legacyBrief,
  pairsBrief,
  calibratedBrief,
  packet,
  authors,
  fixture,
  hash,
  limit,
  opponent,
  plan,
  seats,
  soldiers,
  protocol,
} from "./design.mjs"
import {
  prepare,
  load,
  write,
  freeze,
  metadata,
  template,
  submit,
  locked,
  sourcePath,
} from "./session.mjs"
import { condition, score, total, results, repeats } from "./results.mjs"
import { verdict, checkStart } from "./evidence.mjs"
import { report, feedback } from "./report.mjs"
import { run } from "./run.mjs"
test("every generated author packet explains memory and opening detection", () => {
  for (const version of [legacyBrief, brief, pairsBrief, calibratedBrief]) {
    const files = packet(version)
    assert.match(
      files["brief.md"],
      /null StrategyMemory per player and null SoldierMemory per Soldier/,
    )
    assert.match(files["brief.md"], /startingSide/)
    assert.match(files["interface.d.ts"], /type PlayerSide = "bottom" \| "top"/)
    assert.equal(
      files["interface.d.ts"].match(/readonly startingSide: PlayerSide/g)
        ?.length,
      2,
    )
    assert.match(files["brief.md"], /phaseNumber === 1 && roundNumber === 1/)
    assert.match(
      files["interface.d.ts"],
      /Private to one Soldier. Starts at null each Match/,
    )
    assert.match(
      files["interface.d.ts"],
      /Private to one player. Starts at null each Match/,
    )
  }
})

const entries = (stage) =>
  Object.fromEntries(
    seats.map((seat) => {
      const { source, meta } = fixture(seat, stage)
      return [seat, { ...meta, sha: digest(source) }]
    }),
  )
const initial = plan("initial", entries("initial"))
const revised = plan("revision", entries("revision"))
const final = plan("final", entries("revision"))
test("40 unique scheduled conditions, two declared repeats and paired practice", () => {
  const all = [...initial, ...revised, ...final]
  assert.equal(new Set(all.map((r) => r.key)).size, 40)
  assert.equal(new Set(all.map((r) => r.match.matchId)).size, 40)
  assert.deepEqual(initial, plan("initial", entries("initial")))
  const comparable = ({ arenaVariant, slot, bottom, top }) => ({
    arenaVariant,
    slot,
    bottom,
    top,
  })
  assert.deepEqual(initial.map(comparable), revised.map(comparable))
  for (const key of protocol().repeats) assert(all.some((r) => r.key === key))
  assert.equal(protocol().repeats.length, 2)
  for (let i = 0; i < 40; i += 4)
    assert.equal(new Set(all.slice(i, i + 4).map(condition)).size, 4)
  for (const r of all)
    for (const side of ["bottom", "top"])
      assert.match(
        r.match[side + "StrategyRevisionId"],
        /structured-v1.*stone-cover-v1/,
      )
})
test("practice opponent and other author cannot be duplicate files", () => {
  const e = entries("initial")
  for (const sha of [digest(opponent), e.beta.sha])
    assert.throws(
      () => plan("initial", { ...e, alpha: { ...e.alpha, sha } }),
      /Duplicate/,
    )
})
test("a player timeout preserves the outcome but excludes the whole group", () => {
  const fault = verdict([
    {
      type: "RUNTIME_VIOLATION",
      context: { actingPlayerId: "player:duel:b" },
      payload: { type: "TIMEOUT" },
    },
    {
      type: "MATCH_ENDED",
      payload: { type: "WIN", winnerPlayerId: "player:duel:a" },
    },
  ])
  assert.equal(fault.result, "W")
  assert.equal(fault.status, "player violation")
  assert.equal(fault.violations[0].type, "TIMEOUT")
  const group = final
    .slice(0, 4)
    .map((r, i) => ({ ...r, status: "ok", result: "WWDL"[i] }))
  assert.deepEqual(score(group), { wins: 2, draws: 1, losses: 1, points: 2.5 })
  assert.equal(score(group, true).points, 1.5)
  assert.equal(total([score(group), score(group, true)]), 0.5)
  assert.equal(total([score(group), null]), null)
  assert.equal(score(group.slice(1)), null)
  for (const invalid of [
    group[1],
    { ...group[0], ...fault },
    { ...group[0], status: "system timeout" },
    { ...group[0], status: "missing" },
  ])
    assert.equal(score([invalid, ...group.slice(1)]), null)
})
test("canonical starts accept terrain permutations but reject shifted stones or clipped Soldiers", () => {
  for (const row of [final[0], final[4]]) {
    const board = {
      bounds: row.arenaVariant.initialBounds,
      terrainStones: row.arenaVariant.terrainStones.toReversed(),
      soldiers: soldiers.map((s) => ({
        ...s,
        ownerPlayerId: s.id.startsWith("bottom")
          ? row.slot.bottomPlayerId
          : row.slot.topPlayerId,
      })),
    }
    checkStart(board, row)
    assert.throws(() =>
      checkStart({ ...board, terrainStones: [{ x: 12, y: 1 }] }, row),
    )
    board.soldiers[0].position = { x: 12, y: 11 }
    assert.throws(() => checkStart(board, row))
  }
})
test("assistance cannot be passed off as model-only and labels are safe", () => {
  const entry = { ...template, alias: "A" }
  assert.equal(metadata(entry, "files").provenance, "self-reported")
  for (const change of [
    { intervention: "coach" },
    { track: "fixture" },
    { alias: "<script>" },
    { model: "" },
  ])
    assert.throws(() => metadata({ ...entry, ...change }, "files"))
  assert.equal(
    metadata(
      { ...entry, track: "human-assisted", intervention: "coach" },
      "files",
    ).track,
    "human-assisted",
  )
})
function session(t) {
  const path = mkdtempSync(tmpdir() + "/exhibition-")
  t.after(() => rmSync(path, { recursive: true, force: true }))
  const dir = path + "/test"
  prepare(dir, "files")
  return dir
}
test("invalid TypeScript consumes its slot without disclosing private input", (t) => {
  const dir = session(t),
    state = load(dir)
  write(dir + "/bad.ts", "export default { // secretSample")
  write(dir + "/meta.json", {
    ...template,
    alias: "First",
    settings: "secretSettings",
  })
  assert.equal(
    submit(dir, state, "initial", "alpha", dir + "/bad.ts", dir + "/meta.json")
      .status,
    "validation failure",
  )
  assert.throws(() => freeze(dir, state, "initial"))
  assert.throws(() => feedback(dir, state))
  report(dir, state)
  const html = readFileSync(dir + "/report/index.html", "utf8")
  assert.match(html, /validation failure/)
  assert.doesNotMatch(html, /secretSample|secretSettings/)
})
test("two file imports, idempotent re-import, locks, budget and frozen file substitution", (t) => {
  const dir = session(t)
  let state = load(dir)
  locked(dir, () => assert.throws(() => locked(dir, () => {}), /EEXIST/))
  for (const seat of seats) {
    const file = dir + "/" + seat + ".txt",
      info = file + ".json"
    write(file, fixture(seat, "initial").source)
    write(info, { ...template, alias: seat })
    const first = submit(dir, state, "initial", seat, file, info)
    assert.equal(first.status, "accepted")
    state = load(dir)
    assert.deepEqual(submit(dir, state, "initial", seat, file, info), first)
    writeFileSync(file, "export default {}")
    assert.throws(
      () => submit(dir, state, "initial", seat, file, info),
      /consumed/,
    )
    assert.throws(
      () => submit(dir, state, "revision", seat, file, info),
      /feedback/,
    )
  }
  freeze(dir, state, "initial")
  assert.throws(() => run(dir, state, "revision"), /Freeze/)
  assert(results(dir, state, "initial").every((r) => r.status === "missing"))
  state.elapsed = limit
  run(dir, state, "initial")
  assert.equal(Object.keys(state.attempts).length, 0)
  assert.match(load(dir).stop, /budget/)
  writeFileSync(sourcePath(dir, "alpha", "initial"), "changed")
  assert.throws(() => load(dir), /Changed submission/)
})

// Optional read-only proof against this operator's own completed rehearsal.
// The exhausted budget also prevents a test regression from launching a Match.
test(
  "reconstruct the pilot, resume without launches and verify every recording",
  { skip: !process.env.EXHIBITION_AUDIT },
  (t) => {
    const name = process.env.EXHIBITION_AUDIT
    assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
    const src = ".strategy-lab/exhibition/" + name
    const dir = mkdtempSync(tmpdir() + "/replay-audit-")
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const path of [
      "brief",
      "private",
      "raw",
      "protocol.json",
      "initial.json",
      "revision.json",
      "state.json",
    ])
      cpSync(src + "/" + path, dir + "/" + path, { recursive: true })
    const state = load(dir)
    assert.equal(Object.keys(state.attempts).length, 42)
    assert(state.elapsed > 0 && state.elapsed <= limit)
    assert.deepEqual(repeats(dir, state), ["identical", "identical"])
    const first = authors(state)[0]
    if (state.paired || state.entries.initial[first].brief === brief) {
      const practice = results(dir, state, "initial")
      for (const seat of authors(state)) {
        const packet = authorPacket(
          practice.filter((row) => row.a === seat),
          state.paired,
        )
        assert.equal(
          JSON.stringify(packet, null, 2),
          readFileSync(
            dir + "/private/issued/" + seat + "/results.json",
            "utf8",
          ),
          "The original author packet must be reproducible from public replays",
        )
      }
    }
    state.elapsed = limit
    const copy = structuredClone(state)
    run(dir, state, "initial")
    run(dir, state, "revision")
    assert.deepEqual(state, copy)
    const rows = results(dir, state, "final")
    assert.equal(rows.length, 8)
    assert(rows.every((r) => r.status === "ok"))
    assert.equal(hash(rows), hash(results(dir, state, "final")))
    for (const row of rows) {
      assert.deepEqual(
        row.practice.phases.map(({ phase, own, opponent }) => ({
          phase,
          own: opponent,
          opponent: own,
        })),
        row.rival.phases,
      )
    }
    if (state.entries.revision[first].noteHash) {
      const path = dir + "/private/" + first + "/revision.txt"
      const original = readFileSync(path)
      writeFileSync(path, "changed")
      assert.throws(() => load(dir, false), /Changed private note/)
      writeFileSync(path, original)
    }
    const bytes = readFileSync(dir + "/revision.json")
    const target = JSON.parse(bytes).rows[0]
    const path = dir + "/raw/" + target.key + ".gz"
    rmSync(path)
    assert.throws(() => load(dir), /ENOENT/)
    assert.equal(
      results(dir, load(dir, false), "revision")[0].status,
      "missing recording",
    )
    const file = sourcePath(dir, first, "revision")
    writeFileSync(file, "changed")
    assert.throws(() => load(dir, false), /Changed submission/)
  },
)

test("packet counts first ACTIVE exits and separates Pushes, including blocked attempts", () => {
  const events = []
  function add(type, payload = {}, phaseNumber = 1, roundNumber = 1) {
    events.push({
      type,
      payload,
      sequence: events.length,
      context: { phaseNumber, roundNumber },
    })
  }
  const soldierId = "bottom-soldier-1"
  add("MATCH_STARTED")
  add("ROUND_STARTED")
  add("ACTION_EMITTED", {
    soldierId,
    action: { type: "MOVE", direction: "LEFT" },
  })
  add("PUSH_BLOCKED", { soldierId, targetSoldierId: "top-soldier-5" })
  add("PUSH_RESOLVED", {
    soldierId: "bottom-soldier-2",
    targetSoldierId: "top-soldier-5",
  })
  add("PUSH_BLOCKED", { soldierId: "top-soldier-3" })
  add("SOLDIER_STONED", { soldierId, reason: "BACKSTAB" })
  add("SOLDIER_FELL", { soldierId, reason: "BOARD_CONTRACTION" }, 1, 4)
  add(
    "SOLDIER_FELL",
    { soldierId: "bottom-soldier-2", reason: "BOARD_CONTRACTION" },
    1,
    4,
  )
  add("ROUND_STARTED", {}, 2)
  add("MATCH_ENDED", {}, 2)
  const states = events.map((e, i) => ({
    board: {
      bounds: { minX: 0, maxX: 11 },
      soldiers: soldiers.filter((s, j) => i < 9 || j >= 2),
      terrainStones: [],
    },
  }))
  const replay = { mode: "public", projection: { events }, states }
  const summary = practiceEvidence(replay, "bottom")
  assert.equal(summary.losses.backstab, 1)
  assert.equal(summary.losses.contraction, 1)
  assert.deepEqual(summary.pushes, { successful: 1, blocked: 1 })
  assert.deepEqual(summary.phases, [
    { phase: 1, own: 6, opponent: 8 },
    { phase: 2, own: 6, opponent: 8 },
  ])
  assert.throws(() => practiceEvidence({ ...replay, mode: "owner" }, "bottom"))
})

test("both packets use identical caps and exclude the other author, private fields and final results", () => {
  const rows = initial.map((row) => ({
    ...row,
    result: "L",
    view: { frames: ["private-marker"] },
    status: "ok",
    violations: [],
    practice: {
      losses: {},
      pushes: {},
      phases: [],
      moments: [{ event: 2 }, { event: 3 }, { event: 4 }],
    },
  }))
  for (const seat of seats) {
    const own = rows.filter((r) => r.a === seat)
    const packet = authorPacket(own)
    assert.equal(packet.starts.length, 8)
    assert.equal(new Set(packet.exchanges.map((e) => e.start)).size, 3)
    assert.deepEqual(packet, authorPacket(own))
    assert.doesNotMatch(
      JSON.stringify(packet),
      /private-marker|alpha|beta|revision|objective|memory|awareness|source/i,
    )
    assert.throws(() => authorPacket(own.slice(1)))
    assert.throws(() => authorPacket([...own.slice(1), own[2]]))
    assert.throws(() =>
      authorPacket([...own.slice(1), { ...own[0], stage: "final" }]),
    )
    assert.throws(() =>
      authorPacket([...own.slice(1), rows.find((r) => r.a !== seat)]),
    )
  }
})
