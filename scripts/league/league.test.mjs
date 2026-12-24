import { setTimeout } from "node:timers"
import { URL } from "node:url"
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  directory,
  prepare,
  read,
  write,
  turnPath,
  state,
  statePath,
  summary,
  open,
  seats,
  releasePath,
  freeze,
} from "./store.mjs"
import { author, rules } from "./actions.mjs"
import { matrix, table, schedule, compare } from "./director.mjs"
import { report } from "./report.mjs"

function fixture(t, challenge = false, training = false) {
  const parent = mkdtempSync(join(tmpdir(), "model-league-"))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const dir = parent + "/rehearsal"
  prepare(dir, true, challenge, training)
  const st = state(dir)
  st.connected = seats
  write(statePath(dir), st)
  open(dir)
  return dir
}
test("start delivers the memory contract in every author format", async (t) => {
  for (const mode of ["pilot", "challenge", "training"]) {
    const dir = fixture(t, mode !== "pilot", mode === "training")
    const packet = await author(dir, "a", 1)("start", { full: true })
    assert.match(
      packet.brief,
      /null StrategyMemory per player and null SoldierMemory per Soldier/,
    )
    assert.match(packet.brief, /startingSide/)
    assert.match(packet.interface, /activationSchedule/)
    assert.match(packet.interface, /A return earns no new credit/)
    assert.match(packet.brief, /A1 B1 A2 B2/)
    assert.match(packet.brief, /After Cycle 12/)
    assert.doesNotMatch(packet.brief, /snake order|immediate reversal ends/i)
    assert.match(packet.interface, /activationMemory/)
    assert.match(packet.interface, /WAIT/)
    assert.match(packet.brief, /function cellsFor/)
    assert.equal(packet.coordinateMode, "relative-v1")
    assert(!("example" in packet))
    assert.deepEqual(
      packet.examples.map((e) => e.id),
      ["skeleton", "minimal", "objective", "memory", "grid"],
    )
    const peer = author(dir, "b", 1)
    assert.deepEqual((await peer("start")).examples, packet.examples)
    for (const { id } of packet.examples) {
      const a = await author(dir, "a", 1)("get_example", { id })
      assert.deepEqual(await peer("get_example", { id }), a)
      assert.equal(a.runnable, id !== "skeleton")
      assert(a.source.includes("soldierBrain"))
    }
    const after = await peer("status")
    assert.equal(after.practiceUsed, 0)
    assert.equal(after.playground.used, 0)
    assert.equal(after.saved, false)
    assert.match(packet.brief, /initialInitiative/)
    assert.match(packet.brief, /revisionIds/)
    assert.match(packet.brief, /practiceCoverage/)
    assert.match(packet.brief, /followUps/)
    for (const name of [
      "inspect_activation",
      "query_replay",
      "practice_diagnostics",
    ]) {
      assert(packet.brief.includes(name))
      if (mode !== "pilot")
        assert(
          readFileSync(dir + "/brief/assignment.txt", "utf8").includes(name),
        )
    }
    assert.match(packet.interface, /type PlayerSide = "bottom" \| "top"/)
    assert.equal(
      packet.interface.match(/readonly startingSide: PlayerSide/g)?.length,
      2,
    )
    assert.match(packet.brief, /phaseNumber === 1 && roundNumber === 1/)
    assert.match(
      packet.interface,
      /Private to one Soldier. Starts at null each Match/,
    )
    assert.match(
      packet.interface,
      /Private to one player. Starts at null each Match/,
    )
    assert.match(packet.brief, /get_example/)
  }
})

const sub = {
  source: "private source",
  statement: "public",
  notebook: "secret note",
}
const saved = {
  revision: { id: "frozen", valid: true, ...rules },
  validation: { valid: true },
}
test("challenge revisions require two own prior Matches and a completed trial, then allow reverting", async (t) => {
  const dir = fixture(t, true)
  const solo = "match-set:workshop:practice:solo"
  const api = {
    requestData: async (path, schema, body) => {
      if (path === "workshop/revisions") return saved
      if (path === "workshop/tests") {
        assert.equal(body.startingSide, "top")
        return { matchSetId: solo, opponentRevisionId: "preset" }
      }
      if (path === "workshop/tests/" + encodeURIComponent(solo))
        return {
          matchSetId: solo,
          revisionId: "frozen",
          opponentRevisionId: "preset",
          arenaVariantId: "arena:smoke:v1",
          seed: "seed:smoke:001:practice1",
          startingSide: "top",
          matchCount: 1,
          status: "complete",
          scoring: { complete: true },
          matches: [
            {
              status: "complete",
              matchId: "match:" + solo + ":0",
              outcome: { type: "WIN" },
            },
          ],
        }
      const p = new URL(path, "http://localhost").searchParams
      if (p.has("query"))
        return {
          matchId: p.get("match"),
          perspective: "spectator",
          total: 0,
          events: [],
          offset: 0,
          nextOffset: null,
        }
      return {
        matchId: p.get("match"),
        sequence: Number(p.get("sequence")),
        result: "Draw",
      }
    },
  }
  const first = author(dir, "a", 1, api)
  assert.match(
    (await first("start", { full: true })).brief,
    /Compete for the title/,
  )
  await first("submit", sub)
  await first("finish")
  const games = ["a", "a", "c"].map((blue, i) => ({
    blue,
    orange: "b",
    id: "match:match-set:workshop:practice:league:" + i,
  }))
  write(releasePath(dir, 1), { games })
  write(statePath(dir), { ...state(dir), stage: "released" })
  open(dir)
  const call = author(dir, "a", 2, api)
  await call("start")
  await assert.rejects(call("finish"), /standings/)
  await call("standings", { day: 1 })
  await assert.rejects(
    call("query_replay", {
      matchId: "match:match-set:workshop:practice:missing:0",
    }),
    /released Matches/,
  )
  await assert.rejects(
    call("practice_diagnostics", { matchId: games[0].id }),
    /completed practice/,
  )
  assert.equal((await call("query_replay", { matchId: games[1].id })).total, 0)
  for (const i of [0, 0, 2]) await call("replay", { matchId: games[i].id })
  await assert.rejects(call("finish"), /two different/)
  await call("replay", { matchId: games[1].id })
  await assert.rejects(
    call("practice", {
      arena: "smoke",
      opponent: "reckless",
      startingSide: "left",
    }),
  )
  const trial = { arena: "smoke", opponent: "reckless", startingSide: "top" }
  await call("practice", trial)
  assert.equal((await call("status")).slots[0].startingSide, "top")
  assert.equal((await call("result", { slot: 1 })).team, "Orange")
  await assert.rejects(call("finish"), /changed source/)
  await call("submit", { ...sub, source: "test change" })
  await call("practice", trial)
  await assert.rejects(call("finish"), /changed source/)
  await call("result", { slot: 2 })
  await assert.rejects(call("finish"), /weakness/)
  const review = {
    weakness: "lost the center",
    test: "drew against Reckless",
    decision: "prefer earlier defense",
    keepPrevious: true,
  }
  assert((await call("finish", review)).carried)
  const turn = read(turnPath(dir, 2, "a"))
  assert.equal(turn.entry.source, sub.source)
  assert.deepEqual(turn.review, review)
  assert.equal(turn.reviewed.length, 2)
})
test("bounded seat, clock survives reconnect, stale clients and cross-seat reads denied", async (t) => {
  const dir = fixture(t)
  let time = 2000
  const api = { requestData: async () => saved }
  const call = author(dir, "a", 1, api, () => time)
  assert.throws(() => directory("../other"))
  assert.throws(() => author(dir, "../b", 1))
  await assert.rejects(call("submit", sub), /start/)
  await assert.rejects(call("start", { seat: "b" }))
  const packet = await call("start", { full: true })
  assert.equal(packet.secondsLeft, 600)
  assert(!/A win earns 1|8,000|Scout|Pincer/.test(packet.brief))
  assert(packet.interface.includes("hasAdvancedThisActivation"))
  await call("submit", sub)
  assert.equal(
    (await author(dir, "b", 1, api)("start", { full: true })).source,
    null,
  )
  await assert.rejects(call("standings", { day: 1 }), /released/)
  await assert.rejects(
    call("replay", { matchId: "match:match-set:workshop:practice:bad:0" }),
    /released/,
  )
  time += 599000
  assert.equal(
    (await author(dir, "a", 1, api, () => time)("start")).secondsLeft,
    1,
  )
  time += 1000
  await assert.rejects(call("submit", sub), /expired/)
  await assert.rejects(freeze(dir), /still open/)
  assert(!existsSync(releasePath(dir, 1)))
  assert.equal(read(turnPath(dir, 1, "a")).entry.source, sub.source)
})
test("missed opener fails closed, late validation never displaces valid entry", async (t) => {
  const dir = fixture(t)
  let time = 1000
  const call = author(
    dir,
    "a",
    1,
    {
      requestData: async () => {
        time += 301000
        return saved
      },
    },
    () => time,
  )
  await call("start")
  await call("submit", sub)
  await assert.rejects(call("submit", { ...sub, source: "late" }), /Deadline/)
  assert.equal(read(turnPath(dir, 1, "a")).entry.source, sub.source)
  await author(dir, "b", 1, {}, () => 1)("start")
  await assert.rejects(freeze(dir), /No valid opening/)
})
test("an uncertain launch stays reserved and prevents accidental re-dispatch", async (t) => {
  const dir = fixture(t)
  let times = 0
  const call = author(dir, "c", 1, {
    requestData: async (path) => {
      if (path === "workshop/revisions") return saved
      times++
      throw Error("lost response")
    },
  })
  await call("start")
  await call("submit", sub)
  for (let i = 0; i < 4; i++)
    await assert.rejects(
      call("practice", { arena: "smoke", opponent: "reckless" }),
      (e) => e.details.code === "ambiguous_write",
    )
  assert.equal(times, 1)
  assert.equal((await call("status")).slots[0].status, "unconfirmed")
})
test("locked day releases common scouting, preserves only own private materials and defaults to the previous entry", async (t) => {
  const dir = fixture(t)
  for (const s of seats) {
    const call = author(dir, s, 1, { requestData: async () => saved })
    await call("start")
    await call("submit", { ...sub, source: sub.source + s })
    await call("finish")
    await assert.rejects(call("submit", sub), /locked/)
  }
  await freeze(dir)
  const st = state(dir)
  assert.equal(st.stage, "locked")
  const shared = {
    fixtures: true,
    day: 1,
    teams: st.teams,
    standings: [],
    table: [],
    statements: [{ team: "a", statement: "</script><script>bad()</script>" }],
    games: [],
  }
  write(releasePath(dir, 1), shared)
  write(statePath(dir), { ...st, stage: "released" })
  open(dir)
  await assert.rejects(author(dir, "a", 1)("start"), /closed/)
  for (const s of seats) {
    const call = author(dir, s, 2, {}, () => 1000)
    const data = await call("start", { full: true })
    assert.equal(data.source, sub.source + s)
    assert.equal(data.notebook, sub.notebook)
    assert.equal((await call("standings", { day: 1 })).statements.length, 1)
  }
  await freeze(dir)
  assert(summary(dir).turns.every((t) => t.locked && t.carried))
  report(dir)
  const { readFileSync } = await import("node:fs")
  assert.doesNotMatch(
    readFileSync(dir + "/public/index.html", "utf8"),
    /secret note|private source|<script>bad/,
  )
})
const teams = Object.fromEntries(seats.map((s) => [s, { handle: s }]))
function fake(plan) {
  const rows = []
  for (const blue of plan.players)
    for (const orange of plan.players)
      if (blue !== orange)
        for (const first of [blue, orange])
          rows.push({
            blue,
            orange,
            first,
            winner: first,
            id: rows.length.toString(),
            arena: plan.arena,
            subject: plan.subject,
          })
  return rows
}
test("four conditions per pairing, independent scoring, corruption and failures rejected", () => {
  const plan = schedule(false)[0]
  const games = fake(plan)
  const room = {
    matches: games.map((g) => ({
      ...g,
      bottom: g.blue,
      top: g.orange,
      status: "complete",
    })),
    standings: table(games).map(({ team, points, wins, losses, draws }) => ({
      handle: team,
      points,
      wins,
      losses,
      draws,
    })),
  }
  assert.equal(matrix(room, teams, seats).length, 24)
  assert.equal(table(games)[3].rank, 1)
  room.matches[0].status = "failed_system"
  assert.throws(() => matrix(room, teams, seats))
  room.matches[0] = { ...room.matches[1], id: "other" }
  assert.throws(() => matrix(room, teams, seats), /Duplicate/)
})
test("frozen comparison matches each original condition once and preserves pair ordering", () => {
  const opening = schedule(false).flatMap(fake)
  const results = schedule(true).flatMap(fake)
  assert.equal(opening.length * 3, 144)
  assert.equal(results.length, 96)
  assert(schedule(true).every((p) => p.players[0] < p.players[1]))
  const a = results.find((g) => g.subject === "a" && g.winner === "a")
  a.winner = null
  const change = compare(opening, results)
  assert.equal(change[0].regressed, 1)
  assert.equal(change[0].after, change[0].before - 2)
  assert.equal(change[1].regressed, 0)
  assert.throws(() => compare(opening, results.slice(1)))
})
test("a pending solo prevents overlapping requests without spending a slot", async (t) => {
  const dir = fixture(t)
  const call = author(dir, "b", 1, {
    requestData: async (path) =>
      path === "workshop/revisions"
        ? saved
        : { matchSetId: "match-set:workshop:practice:solo" },
  })
  await call("start")
  await call("submit", sub)
  const args = { arena: "standard-cross", opponent: "reckless" }
  await call("practice", args)
  await assert.rejects(call("practice", args), /No slot consumed/)
  const status = await call("status")
  assert.equal(status.practiceUsed, 1)
  assert.equal(status.slots[0].status, "poll result")
})

test("Standard Cross checks the whole geometry regardless of terrain order", async () => {
  const { verifyOpening } = await import("./director.mjs")
  const {
    CANONICAL_ARENA_CATALOG_V1_37,
    INITIAL_BOUNDS,
    BOTTOM_STARTING_POSITIONS,
    TOP_STARTING_POSITIONS,
  } = await import("@cowards/spec")
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:standard-cross:v1",
  )
  const soldiers = [
    ...BOTTOM_STARTING_POSITIONS.map((position) => ({
      position,
      ownerPlayerId: "one",
      status: "ACTIVE",
      facing: "UP",
    })),
    ...TOP_STARTING_POSITIONS.map((position) => ({
      position,
      ownerPlayerId: "two",
      status: "ACTIVE",
      facing: "DOWN",
    })),
  ]
  const r = {
    blue: "one",
    orange: "two",
    arena: arena.id,
    after: {
      bounds: INITIAL_BOUNDS,
      soldiers,
      terrainStones: arena.terrainStones.slice().reverse(),
    },
  }
  verifyOpening(r, "standard-cross")
  r.after.terrainStones[0] = { x: 12, y: 4 }
  assert.throws(() => verifyOpening(r, "standard-cross"))
  r.after.terrainStones = arena.terrainStones
  soldiers[0].position = { x: -1, y: 11 }
  assert.throws(() => verifyOpening(r, "standard-cross"))
})

test("extend only a completed season and retain the frozen lineup and all earlier releases", async (t) => {
  const { extend, comparisonLabel } = await import("./store.mjs")
  const dir = fixture(t)
  assert.throws(() => extend(dir))
  const st = state(dir)
  for (const day of [1, 2, 3]) {
    write(releasePath(dir, day), {
      day,
      teams: st.teams,
      games: schedule(false).flatMap(fake),
      table: [],
      standings: [day],
      statements: [],
    })
    for (const s of seats)
      write(turnPath(dir, day, s), {
        finished: 1,
        entry: { ...sub, id: s + day, source: s + day },
      })
  }
  const path = dir + "/public/comparison.json"
  const checkpoint = { games: schedule(true).flatMap(fake) }
  write(path, checkpoint)
  write(statePath(dir), { ...st, day: 3, stage: "complete" })
  extend(dir)
  assert.throws(() => extend(dir))
  assert.notEqual(comparisonLabel(3), comparisonLabel(6))
  assert(existsSync(dir + "/connect/6-d.json"))
  for (const day of [4, 5, 6]) {
    open(dir)
    assert.equal(summary(dir).day, day)
    for (const s of seats) {
      const call = author(dir, s, day, {})
      const packet = await call("start", { full: true })
      assert.match(packet.brief, /six matchdays/)
      assert.equal(packet.source, s + "3")
      assert.equal(packet.notebook, sub.notebook)
      assert.deepEqual((await call("standings", { day: day - 1 })).standings, [
        day - 1,
      ])
      await assert.rejects(call("standings", { day }), /prior/)
      await call("finish")
    }
    await freeze(dir)
    write(releasePath(dir, day), {
      day,
      standings: [day],
      statements: [],
      games: [],
    })
    write(statePath(dir), { ...state(dir), stage: "released" })
  }
  assert.throws(() => open(dir))
  assert.deepEqual(read(path), checkpoint)
})

test("training allows free practice choices and restricts rival information to public play", async (t) => {
  const parent = mkdtempSync(join(tmpdir(), "training-"))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const dir = parent + "/example"
  prepare(dir, true, true, true)
  const st = state(dir)
  write(statePath(dir), { ...st, connected: seats })
  open(dir)
  let clock = 1000
  const api = {
    requestData: async (path) => {
      if (path === "workshop/revisions") return saved
      const params = new URL(path, "http://localhost").searchParams
      return { matchId: params.get("match"), sequence: 0, result: "Draw" }
    },
  }
  const call = author(dir, "a", 1, api, () => clock)
  const packet = await call("start", { full: true })
  assert.equal(packet.secondsLeft, 900)
  assert.match(packet.brief, /four optional private/)
  await call("submit", sub)
  await assert.rejects(call("practice", { arena: "smoke", opponent: "b" }))
  const turn = read(turnPath(dir, 1, "a"))
  assert.equal(turn.entry.statement, "")
  assert.equal(turn.practice.length, 0)
  write(turnPath(dir, 1, "a"), { ...turn, paused: 90000 })
  clock += 91000
  assert.equal((await call("status")).secondsLeft, 899)
  await call("finish")
  const games = [1, 2].map((i) => ({
    blue: "a",
    orange: "b",
    id: "match:match-set:workshop:practice:league:" + i,
  }))
  write(releasePath(dir, 1), {
    games,
    table: [],
    standings: [],
    statements: ["hidden"],
  })
  write(statePath(dir), { ...state(dir), stage: "released" })
  open(dir)
  const next = author(dir, "a", 2, api, () => clock)
  await next("start")
  assert.deepEqual(await next("standings", { day: 1 }), {
    table: [],
    standings: [],
  })
  await assert.rejects(
    next("replay", {
      matchId: "match:match-set:workshop:practice:hidden:1",
      sequence: 0,
    }),
  )
  for (const g of games) await next("replay", { matchId: g.id, sequence: 0 })
  const locked = await next("finish", {
    weakness: "example",
    test: "skip",
    decision: "keep",
    keepPrevious: true,
  })
  assert.equal(locked.locked, true)
})

test("same-seat submissions survive replacement and carry, with one ordinary slot per launch", async (t) => {
  const dir = fixture(t)
  const id = (key) =>
    "strategy-revision:workshop:typescript:structured-v1:stone-cover-v1:" +
    key.repeat(64)
  const launches = []
  const api = {
    requestData: async (path, _schema, body) => {
      if (path === "workshop/revisions")
        return {
          ...saved,
          revision: { ...saved.revision, id: id(body.source) },
        }
      assert.equal(path, "workshop/tests")
      launches.push(body)
      return {
        matchSetId: "match-set:workshop:practice:solo",
        opponentRevisionId: body.opponentId,
      }
    },
  }
  const own = author(dir, "a", 1, api),
    other = author(dir, "b", 1, api)
  await own("start")
  await other("start")
  await own("submit", { ...sub, source: "a" })
  // Upgrade a mid-turn save that predates the private revision list.
  const path = turnPath(dir, 1, "a")
  const first = read(path)
  delete first.submissions
  write(path, first)
  await own("submit", { ...sub, source: "b" })
  await own("submit", { ...sub, source: "d" })
  assert.deepEqual((await own("status", { history: true })).revisionIds, [
    id("a"),
    id("b"),
    id("d"),
  ])
  await other("submit", { ...sub, source: "c" })
  const args = {
    arena: "standard-cross",
    startingSide: "top",
    initialInitiative: "second",
    opponent: id("a"),
  }
  assert.deepEqual((await other("status", { history: true })).revisionIds, [
    id("c"),
  ])
  await assert.rejects(other("practice", args), /unavailable/)
  await assert.rejects(own("practice", { ...args, initialInitiative: "last" }))
  await assert.rejects(own("practice", { ...args, opponent: "vice" }))
  assert.equal((await other("status")).practiceUsed, 0)
  assert.equal((await own("status")).practiceUsed, 0)
  const run = await author(dir, "a", 1, api)("practice", args)
  assert.equal(run.practiceUsed, 1)
  assert.equal(run.slots[0].revisionId, id("d"))
  assert.equal(run.slots[0].opponentRevisionId, id("a"))
  assert.equal(run.slots[0].seed, "seed:smoke:001:practice")
  assert.deepEqual(launches, [
    {
      revisionId: id("d"),
      opponentId: id("a"),
      presetId: "standard-v1",
      startingSide: "top",
      initialInitiative: "second",
    },
  ])
  write(statePath(dir), { ...state(dir), stage: "released" })
  open(dir)
  const next = author(dir, "a", 2, api)
  await next("start")
  assert.deepEqual((await next("status", { history: true })).revisionIds, [
    id("a"),
    id("b"),
    id("d"),
  ])
  await next("practice", { ...args, opponent: id("d") })
  assert.equal(launches[1].opponentId, launches[1].revisionId)
})

test("practice follow-ups use the latest earlier matched slot and count completed starts only", async (t) => {
  const dir = fixture(t)
  const path = turnPath(dir, 1, "a")
  const slot = (i) => {
    const id = "match-set:workshop:practice:solo-" + i
    return {
      id,
      matchId: "match:" + id + ":0",
      arena: "smoke",
      opponent: "reckless",
      revision: "revision-" + i,
      opponentRevisionId: "preset",
      startingSide: "top",
      initialInitiative: "first",
      seed: "seed:smoke:001:practice1",
    }
  }
  const current = slot(4)
  const call = author(dir, "a", 1, {
    requestData: async (url) => {
      if (url.startsWith("workshop/tests/")) {
        const p = read(path).practice.find((x) =>
          url.endsWith(encodeURIComponent(x.id)),
        )
        return {
          matchSetId: p.id,
          revisionId: p.revision,
          opponentRevisionId: p.opponentRevisionId,
          arenaVariantId: "arena:" + p.arena + ":v1",
          seed: p.seed,
          startingSide: p.startingSide,
          initialInitiative: p.initialInitiative,
          matchCount: 1,
          status: "complete",
          scoring: { complete: true },
          matches: [
            {
              status: "complete",
              matchId: p.matchId,
              outcome: { type: "WIN" },
            },
          ],
        }
      }
      return {
        matchId: new URL(url, "http://localhost").searchParams.get("match"),
        sequence: 0,
        scouting: { sides: { Orange: { losses: { noAdvance: 1 } } } },
      }
    },
  })
  await call("start")
  const set = (practice) => write(path, { ...read(path), practice })
  set([slot(1), slot(2), { ...slot(3), failed: true }, current])
  const summary = await call("result", { slot: 4 })
  assert.equal(summary.comparisonUnavailable, true)
  assert.deepEqual(summary.practiceCoverage, {
    bottom: { first: 0, second: 0 },
    top: { first: 3, second: 0 },
  })
  assert.deepEqual(summary.followUps[0], {
    tool: "practice_diagnostics",
    args: { matchId: current.matchId, before: slot(2).matchId },
  })
  assert.deepEqual(
    summary.followUps
      .filter((x) => x.tool === "query_replay")
      .map((x) => x.args),
    [
      {
        matchId: current.matchId,
        team: "Orange",
        action: "MOVE",
        outcome: "failed",
      },
      { matchId: current.matchId, team: "Orange", eventType: "SOLDIER_STONED" },
    ],
  )
  assert.equal(
    (await call("result", { slot: 1 })).followUps.some((x) => x.args.before),
    false,
  )
  for (const mismatch of [
    { arena: "standard-cross" },
    { opponentRevisionId: "different" },
    { opponentRevisionId: undefined },
    { startingSide: "bottom", initialInitiative: "second" },
    { initialInitiative: "second", seed: "seed:smoke:001:practice" },
    { seed: "bad" },
    { failed: true },
    { matchId: undefined },
    { local: true, id: slot(1).matchId },
  ]) {
    set([{ ...slot(1), ...mismatch }, current])
    const result = await call("result", { slot: 2 })
    assert.equal(
      result.followUps.some((x) => x.args.before),
      false,
    )
  }
})

test("a named candidate can reclaim its tested seat without another start or compile", async (t) => {
  const dir = fixture(t)
  const id = (i) =>
    "strategy-revision:workshop:typescript:author-v1:relative-v1:structured-v1:stone-cover-v1:" +
    String(i).repeat(64)
  let clock = 100,
    compilations = 0
  const launches = []
  const api = {
    requestData: async (url, _, body) => {
      if (url === "workshop/revisions")
        return {
          ...saved,
          revision: { ...saved.revision, id: id(++compilations) },
        }
      if (url === "workshop/tests") {
        launches.push(body)
        return {
          matchSetId: "match-set:workshop:practice:solo-" + launches.length,
          opponentRevisionId: "preset",
        }
      }
      if (url.startsWith("workshop/tests/")) {
        const i = Number(url.slice(-1)),
          matchSetId = "match-set:workshop:practice:solo-" + i
        return {
          matchSetId,
          revisionId: launches[i - 1].revisionId,
          opponentRevisionId: i === 3 ? "changed" : "preset",
          arenaVariantId: "arena:smoke:v1",
          seed: "seed:smoke:001:practice1",
          startingSide: "top",
          initialInitiative: "first",
          matchCount: 1,
          status: "complete",
          scoring: { complete: true },
          matches: [
            {
              status: "complete",
              matchId: "match:" + matchSetId + ":0",
              outcome: { type: "WIN" },
            },
          ],
        }
      }
      return {
        matchId: new URL(url, "http://localhost").searchParams.get("match"),
        sequence: 0,
        result: "Draw",
      }
    },
  }
  const connect = (seat) => author(dir, seat, 1, api, () => clock)
  const own = connect("a"),
    rival = connect("b")
  await own("start")
  await rival("start")
  await own("submit", sub)
  await own("name_candidate", { revisionId: id(1), label: "A" })
  await own("practice", {
    arena: "smoke",
    startingSide: "top",
    opponent: "reckless",
  })
  await own("result", { slot: 1 })
  const b = await own("save_candidate", {
    ...sub,
    source: "second",
    label: "B",
  })
  assert.equal(b.revisionId, id(1))
  assert.equal(b.acceptedRevisionId, id(2))
  const index = (await own("status", { index: true })).index
  assert.deepEqual(
    index.map((row) => [row.label, row.tests]),
    [
      ["A", 1],
      ["B", 0],
    ],
  )
  assert.equal(
    (await own("read_packet", { section: "source", revisionId: id(2) })).text,
    "second",
  )
  const args = (await own("status", { revisionId: id(1) })).candidates[0]
    .starts[0].repeat
  await own("practice", { repeatSlot: 1, expectedSlot: 2, revisionId: id(2) })
  await assert.rejects(
    own("practice", { repeatSlot: 1, expectedSlot: 2 }),
    /Stale/,
  )
  assert.deepEqual(launches[1], { ...launches[0], revisionId: id(2) })
  await own("result", { slot: 2 })
  await own("select_candidate", { revisionId: id(2) })
  await own("save_candidate", { ...sub, label: "A" })
  const again = connect("a")
  await again("name_candidate", { revisionId: id(1), label: "return" })
  const status = await again("status", { draft: "second", history: true })
  assert.equal(status.selectedTested, true)
  assert.equal(status.candidates[0].draftMatches, false)
  assert.equal(status.candidates[1].draftMatches, true)
  assert.equal(status.candidates[2].tested, false)
  assert.deepEqual(status.candidates[2].sameSourceIds, [id(1)])
  assert.deepEqual(status.candidates[1].starts[0].repeat, args)
  assert.equal(status.candidates[0].label, "return")
  assert.deepEqual((await rival("status", { history: true })).candidates, [])
  for (const action of ["name_candidate", "select_candidate", "practice"]) {
    await assert.rejects(
      rival(action, {
        revisionId: id(1),
        ...(action === "practice"
          ? args
          : action === "name_candidate"
            ? { label: "A" }
            : {}),
      }),
      /own accepted/,
    )
  }
  const selected = await again("select_candidate", { revisionId: id(1) })
  assert.equal(selected.selectedTested, true)
  assert.equal(selected.revisionId, id(1))
  assert.equal(compilations, 3)
  assert.equal(launches.length, 2)
  await assert.rejects(again("select_candidate", { revisionId: id(9) }))
  await again("practice", { ...args, revisionId: id(3) })
  await assert.rejects(again("result", { slot: 3 }), /mismatched/)
  assert.equal(
    (await again("status", { history: true })).candidates[2].tested,
    false,
  )
  assert.equal(
    (await again("status", { history: true })).candidates[2].missingEvidence,
    true,
  )
  await again("finish")
  await assert.rejects(
    again("select_candidate", { revisionId: id(2) }),
    /locked/,
  )
  assert.equal(read(turnPath(dir, 1, "a")).entry.id, id(1))
  await rival("submit", sub)
  clock += 600001
  assert.equal((await rival("status")).expired, true)
  await assert.rejects(
    rival("select_candidate", { revisionId: id(4) }),
    /expired/,
  )
  assert.equal((await rival("status")).revisionId, id(4))
})

test("one durable playground allowance per seat and day across concurrent and reconnected clients", async (t) => {
  const dir = fixture(t)
  const st = state(dir)
  assert.equal(st.playgroundLimit, 12)
  write(statePath(dir), { ...st, playgroundLimit: 1 })
  const api = {
    async requestData(path, schema, body) {
      assert.match(path, /^workshop\/playground/)
      assert.equal(body.draft.source, "draft")
      return { status: body.preview ? "preview" : "valid" }
    },
  }
  const a = author(dir, "a", 1, api)
  const b = author(dir, "b", 1, api)
  const args = { source: "draft", setup: { method: "soldierBrain" } }
  await assert.rejects(a("playground", args), /start/)
  await a("start")
  await assert.rejects(
    a("playground", {
      ...args,
      setup: { ...args.setup, terrainStones: [{ x: 2, y: 11 }] },
    }),
    /Invalid playground/,
  )
  await assert.rejects(
    a("playground", {
      setup: args.setup,
      revisionId: "strategy-revision:workshop:typescript:" + "f".repeat(64),
    }),
    /own accepted/,
  )
  assert.equal(
    (await a("playground", { ...args, preview: true })).playground.used,
    0,
  )
  const second = author(dir, "a", 1, api)
  const pair = await Promise.allSettled([
    a("playground", args),
    second("playground", args),
  ])
  assert.equal(pair.filter((r) => r.status === "fulfilled").length, 1)
  const reconnect = author(dir, "a", 1, api)
  await assert.rejects(reconnect("playground", args), /No playground/)
  const status = await reconnect("status")
  assert.deepEqual(status.playground, { limit: 1, used: 1, remaining: 0 })
  assert.equal(status.practiceUsed, 0)
  assert.equal(status.saved, false)
  assert.equal((await b("start")).playground.remaining, 1)
})

test("a packet prepared before the playground keeps its original example and tools cannot grant it a budget", async (t) => {
  const dir = fixture(t)
  const legacy = state(dir)
  delete legacy.examples
  delete legacy.playgroundLimit
  write(statePath(dir), legacy)
  const original = readFileSync("scripts/league/example.txt", "utf8")
  write(dir + "/brief/example.ts", original)
  const a = author(dir, "a", 1)
  const packet = await a("start", { full: true })
  assert.equal(packet.example, original)
  assert(!("examples" in packet))
  await assert.rejects(a("get_example", { id: "minimal" }), /this packet/)
  await assert.rejects(
    a("playground", { setup: { method: "soldierBrain" }, source: original }),
    /fresh packet/,
  )
  assert.equal((await a("status")).playground.used, 0)
})

test("an interrupted dispatch stays charged and cannot change a saved entry or the clock", async (t) => {
  const dir = fixture(t, true, true)
  let now = 5000
  const api = {
    requestData: async (path) => {
      if (path === "workshop/revisions") return saved
      now += 3000
      throw Error("connection interrupted")
    },
  }
  const a = author(dir, "a", 1, api, () => now)
  await a("start")
  await a("submit", sub)
  const initial = read(turnPath(dir, 1, "a"))
  await assert.rejects(
    a("playground", {
      source: "trial",
      setup: { method: "selectActivations" },
    }),
    /outcome unknown/,
  )
  const status = await author(dir, "a", 1, api, () => now)("status")
  assert.equal(status.playground.used, 1)
  assert.equal(status.secondsLeft, 897)
  assert.equal(status.practiceUsed, 0)
  const after = read(turnPath(dir, 1, "a"))
  assert.deepEqual(after.entry, initial.entry)
  assert.deepEqual(after.submissions, initial.submissions)
  assert.equal(after.paused, 0)
})

test("packet recovery is paged, seat-local and preserves the clock", async (t) => {
  const dir = fixture(t)
  const a = author(dir, "a", 1)
  await assert.rejects(a("read_packet", { section: "brief" }), /start/)
  const packet = await a("start", { full: true })
  const opened = read(turnPath(dir, 1, "a")).started
  let text = "",
    offset = 0
  do {
    const part = await a("read_packet", {
      section: "brief",
      offset,
      limit: 4000,
    })
    assert(part.text.length <= 4000)
    text += part.text
    offset = part.nextOffset
  } while (offset !== null)
  assert.equal(text, packet.brief)
  assert.equal(read(turnPath(dir, 1, "a")).started, opened)
  await assert.rejects(a("read_packet", { section: "../private/a" }))
})
test("parallel replay reads merge without dropping review evidence", async (t) => {
  const dir = fixture(t, true)
  const ids = [
    "match:match-set:workshop:practice:one:0",
    "match:match-set:workshop:practice:two:0",
  ]
  write(releasePath(dir, 1), {
    games: ids.map((id) => ({ id, blue: "a", orange: "b" })),
  })
  write(statePath(dir), { ...state(dir), stage: "released" })
  open(dir)
  let active = 0,
    peak = 0
  const a = author(dir, "a", 2, {
    async requestData(url) {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setTimeout(resolve, 75))
      active--
      return {
        matchId: new URL(url, "http://localhost").searchParams.get("match"),
        sequence: 0,
      }
    },
  })
  await a("start")
  const list = await a("scout", { day: 1, team: "a", index: true })
  assert.deepEqual(
    list.games.map((g) => g.id),
    ids,
  )
  await Promise.all([...ids, ids[0]].map((matchId) => a("replay", { matchId })))
  assert.equal(peak, 3)
  assert.equal((await a("status")).review.replaysRemaining, 0)
  assert.deepEqual(
    read(turnPath(dir, 2, "a"))
      .reviewed.map((r) => r.matchId)
      .sort(),
    ids,
  )
})
test("sprite defaults match exact model versions and preserve family fallbacks", async () => {
  const { modelSprite, versionSprite } = await import("./sprites.mjs")
  const pick = (model) =>
    modelSprite({ model, name: "Team A", family: "OpenAI" }).name
  for (const [id, name] of [
    ["gpt-6.3-astra", "Astra Starweaver"],
    ["gpt-6.2-sol", "Sol Sunrunner"],
    ["gpt-6.1-terra", "Terra"],
    ["gpt-6.2-astra", "Astra Vesperlance"],
    ["gpt-6-astra", "Astra Starwarden"],
    ["gpt-6.1-sol", "Sol Sunstrider"],
    ["gpt-6-sol", "Sol Halo Cartographer"],
    ["gpt-6-luna", "Luna Sentinel"],
  ]) {
    assert.equal(versionSprite(id).name, name)
    assert.equal(pick(id.toUpperCase()), name)
  }
  for (const id of ["gpt-6.1-astra", "gpt-6.3-sol", "gpt-6.1-luna", "Luna"]) {
    assert.equal(versionSprite(id), undefined)
  }
  assert.equal(pick("gpt-6.1-astra"), "Astra Starweaver")
  assert.equal(pick("gpt-6.3-sol"), "Sol Sunrunner")
  assert.equal(pick("Luna"), "Luna")
  assert.equal(pick("gpt-6.1-luna"), "Luna")
})

test("model sprites follow the model across seats, respect explicit defaults and recover existing art", async () => {
  const { modelSprite, entrantSprite } = await import("./sprites.mjs")
  const team = { name: "Team A", model: "gpt-6.3-astra", family: "OpenAI" }
  const sets = []
  const api = {
    async requestData(path, schema, body) {
      assert.equal(path, "workshop/sprites")
      if (body) {
        const sprite = { id: "aabbccdd-aaaa-4000-8000-123456789012", set: body }
        sets.push(sprite)
        return sprite
      }
      return { defaultId: "auto", sets }
    },
  }
  const id = await entrantSprite(api, team)
  assert.equal(await entrantSprite(api, team), id)
  assert.equal(sets.length, 1)
  assert.equal(
    await entrantSprite(
      { requestData: async () => ({ defaultId: "fox" }) },
      team,
    ),
    "fox",
  )
  assert.equal(await entrantSprite(api, { ...team, model: "other" }), undefined)
  assert.equal(
    new Set(
      ["Astra", "Sol", "Luna", "Terra"].map(
        (model) => modelSprite({ ...team, model }).name,
      ),
    ).size,
    4,
  )
})

test("two live seats read through an outstanding write, preserve selection and log only aggregate evidence", async (t) => {
  const dir = fixture(t, true)
  const { usage } = await import("./usage.mjs")
  const ids = ["a", "b"].map(
    (x) => "strategy-revision:workshop:typescript:" + x.repeat(64),
  )
  const { promise, resolve } = Promise.withResolvers()
  let dispatches = 0
  const calls = ids.map((id, i) =>
    author(dir, seats[i], 1, {
      async requestData() {
        dispatches++
        if (dispatches > 2) await promise
        return { ...saved, revision: { ...saved.revision, id } }
      },
    }),
  )
  const [a, b] = calls
  await Promise.all(
    calls.map(async (call, i) => {
      const opened = await call("start")
      assert(
        !opened.brief &&
          !opened.candidates &&
          opened.sections.includes("entry"),
      )
      assert.equal(
        (await call("read_packet", { section: "reference" })).nextOffset,
        null,
      )
      await call("submit", { ...sub, source: sub.source + i })
    }),
  )
  const outstanding = a("submit", {
    ...sub,
    source: sub.source + "0",
    notebook: "replaced",
  })
  try {
    await assert.rejects(
      a("submit", sub),
      (e) => e.details.code === "contention",
    )
    const [status, page, other] = await Promise.all([
      a("status"),
      a("read_packet", { section: "entry" }),
      b("read_packet", { section: "source" }),
    ])
    assert.equal(status.revisionId, ids[0])
    assert.equal(JSON.parse(page.text).notebook, sub.notebook)
    assert.equal(other.text, sub.source + "1")
    await assert.rejects(
      b("read_packet", { section: "source", revisionId: ids[0] }),
    )
    await assert.rejects(a("read_packet", { section: "brief", offset: 999999 }))
    assert.equal(dispatches, 3)
  } finally {
    resolve()
    await outstanding
  }
  assert.equal(
    (await a("read_packet", { section: "notebook" })).text,
    "replaced",
  )
  const report = usage(dir)[0]
  assert.equal(report.failures.contention, 1)
  assert.equal(report.failures.invalid_request, 1)
  assert(report.tools.start.bytes > 0)
  assert.doesNotMatch(
    readFileSync(turnPath(dir, 1, "a") + ".usage", "utf8"),
    /secret|private source|replaced|strategy-revision/,
  )
})

test("one comparison uses identical inputs, validates both revisions, and rechecks the clock before each dispatch", async (t) => {
  const dir = fixture(t)
  const ids = ["a", "b", "c"].map(
    (x) => "strategy-revision:workshop:typescript:" + x.repeat(64),
  )
  let clock = 100,
    delay = 0
  const bodies = []
  const a = author(
    dir,
    "a",
    1,
    {
      async requestData(route, schema, body) {
        if (route === "workshop/revisions")
          return {
            ...saved,
            revision: { ...saved.revision, id: ids[Number(body.source)] },
          }
        bodies.push(body)
        clock += delay
        return { status: "valid" }
      },
    },
    () => clock,
  )
  await a("start")
  await a("submit", { ...sub, source: "0" })
  await a("save_candidate", { ...sub, source: "1", label: "alternate" })
  const input = {
    revisionId: ids[0],
    compareRevisionId: ids[1],
    setup: { method: "selectActivations" },
  }
  await assert.rejects(a("playground", { ...input, compareRevisionId: ids[2] }))
  await assert.rejects(a("playground", { ...input, preview: true }))
  const pair = await a("playground", input)
  assert.equal(pair.playground.used, 2)
  assert.deepEqual(
    bodies.map((b) => b.draft.source),
    ["0", "1"],
  )
  assert.deepEqual(bodies[0].setup, bodies[1].setup)
  delay = 600001
  await assert.rejects(
    a("playground", input),
    (e) => e.details.code === "expired",
  )
  assert.equal(bodies.length, 3)
  assert.equal((await a("status")).playground.used, 3)
  assert.equal((await a("status")).revisionId, ids[0])
})

test("an interrupted submission is never replayed, and a read cannot credit an expired turn", async (t) => {
  const dir = fixture(t, true)
  const matchId = "match:match-set:workshop:practice:public:0"
  const { promise, resolve } = Promise.withResolvers()
  let writes = 0
  const api = {
    async requestData(path) {
      if (path === "workshop/revisions") {
        if (writes++) throw Error("transport private detail")
        return saved
      }
      await promise
      return { matchId, sequence: 0 }
    },
  }
  const first = author(dir, "a", 1, api)
  await first("start")
  await first("submit", sub)
  await assert.rejects(
    first("submit", sub),
    (e) =>
      e.details.code === "ambiguous_write" && !e.message.includes("private"),
  )
  assert.equal(writes, 2)
  await first("finish")
  write(releasePath(dir, 1), {
    games: [{ id: matchId, blue: "a", orange: "b" }],
  })
  write(statePath(dir), { ...state(dir), stage: "released" })
  open(dir)
  let clock = 1
  const next = author(dir, "a", 2, api, () => clock)
  await next("start")
  const slow = next("replay", { matchId })
  clock += 600001
  resolve()
  await assert.rejects(slow, (e) => e.details.code === "expired")
  assert.equal((await next("status")).review.replaysRemaining, 2)
})

test("four consecutive starts share the original budget including changed conditions", async (t) => {
  const dir = fixture(t)
  const launches = []
  const api = {
    async requestData(path, schema, body) {
      if (path === "workshop/revisions") return saved
      if (path === "workshop/tests") {
        launches.push(body)
        return {
          matchSetId: "match-set:workshop:practice:trial-" + launches.length,
          opponentRevisionId: "preset",
        }
      }
      if (path.startsWith("workshop/tests/")) {
        const last = launches.at(-1)
        const matchSetId = decodeURIComponent(path.split("/").at(-1))
        const { soloPracticeCondition } = await import("@cowards/spec")
        return {
          matchSetId,
          revisionId: last.revisionId,
          matchCount: 1,
          opponentRevisionId: "preset",
          startingSide: last.startingSide,
          initialInitiative: last.initialInitiative,
          seed: soloPracticeCondition(last.startingSide, last.initialInitiative)
            .seed,
          arenaVariantId:
            last.presetId === "smoke-v1"
              ? "arena:smoke:v1"
              : "arena:standard-cross:v1",
          status: "complete",
          scoring: { complete: true },
          matches: [
            {
              matchId: "match:" + matchSetId + ":0",
              status: "complete",
              outcome: { type: "DRAW" },
            },
          ],
        }
      }
      if (path.startsWith("workshop/replay?"))
        return {
          matchId: new URL(path, "http://localhost").searchParams.get("match"),
          sequence: 0,
          result: "Draw",
        }
      throw Error("no diagnostics fixture")
    },
  }
  const call = author(dir, "a", 1, api)
  await call("start")
  await call("submit", sub)
  const conditions = [
    { arena: "smoke", opponent: "cautious" },
    { repeatSlot: 1, arena: "standard-cross" },
    { repeatSlot: 1, startingSide: "top", initialInitiative: "second" },
    { repeatSlot: 1 },
  ]
  for (const [i, args] of conditions.entries()) {
    await call("practice", args)
    const result = await call("result", { slot: i + 1 })
    if (i) assert.equal(result.matched, i === 3)
  }
  assert.equal((await call("status")).practiceRemaining, 0)
  await assert.rejects(call("practice", { repeatSlot: 1 }), /Four practice/)
  assert.equal(launches.length, 4)
})
