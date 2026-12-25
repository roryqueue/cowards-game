import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { Season, prepare } from "./season.mjs"
import { fixture } from "./format.mjs"
import { board, simulate } from "./authors/sdk.mjs"
import { contestantBrief, seatTools } from "./authors/loop.mjs"
import {
  connect,
  estimate,
  usage,
  cost,
  profile,
  hosted,
  balance,
  infer,
  receiveTurn,
} from "./authors/providers.mjs"

const local = { model: "local:v1", transport: "ollama", digest: "a".repeat(64) }
const remote = { model: hosted, transport: "responses" }
const plan = {
  entries: [remote, local],
  days: 2,
  qualification: 1,
  calls: 2,
  cup: 3,
  identity: 1,
  computeUsd: 4,
  contingencyUsd: 5,
}
test("the championship brief uses the frozen format without revealing boards or prescribing tactics", () => {
  const config = {
    roster: fixture(8, 12).teams,
    days: 12,
    openingMinutes: 30,
    cutoff: 4,
    edition: { year: 2026, number: 1 },
    atlas: { openings: [{ name: "SECRET-BOARD" }] },
  }
  const budget = { calls: 32, openingCalls: 64 }
  const brief = contestantBrief(config, { policy: "A", budget })
  assert.match(brief, /12 equally weighted matchdays.*field of 8/)
  assert.match(brief, /top 4 qualify/)
  assert.match(brief, /30 minutes and 64 calls.*15 minutes and 32 calls/)
  assert.match(brief, /private notebook and saved files persist/)
  assert.match(brief, /any released Match/)
  assert.match(brief, /restore any accepted revision/)
  assert.match(brief, /optional public statement/)
  assert.doesNotMatch(
    brief,
    /SECRET-BOARD|fixture-|Quarterfinals|rival:|State a weakness/,
  )
  const larger = contestantBrief(
    { ...config, cutoff: 8, roster: fixture(12, 10).teams, days: 10 },
    { policy: "A", budget },
  )
  assert.match(larger, /10 equally weighted matchdays.*field of 12/)
  assert.match(larger, /top 8 qualify.*Quarterfinals/)
})

test("a pilot gets its own limits and access without championship disclosure rules", (t) => {
  const s = setup(t)
  const brief = contestantBrief(s.config, s.s.authors)
  assert.match(brief, /2 equally weighted matchdays.*field of 2/)
  assert.match(brief, /30 minutes and 2 calls.*15 minutes and 2 calls/)
  assert.match(brief, /rival:/)
  assert.doesNotMatch(brief, /Coward’s Cup|post-event disclosure|Scout only/)
})

test("the plan holds uncached input, output including reasoning, every session and contingency below $100", () => {
  assert.equal(cost(profile(remote), usage(1000, 400, 300, 200)), 0.00076)
  assert.equal(cost(profile(remote), usage(1000, undefined, 300, null)), null)
  assert.throws(() => usage(1000, 1001, 0, null))
  assert.throws(() => usage(1000, 12, 2, 3))
  assert.throws(() => estimate({ ...plan, computeUsd: undefined }))
  assert.throws(() => estimate({ ...plan, cup: 0 }))
  assert.throws(() => estimate({ ...plan, entries: [remote, remote] }))
  assert.throws(() => profile({ ...remote, model: "unpriced" }))
  assert(!estimate({ ...plan, contingencyUsd: 96 }).admit)
  assert(!estimate({ ...plan, calls: 1000 }).admit)
  const unknown = estimate({ ...plan, workload: { input: 123, output: 100 } })
  assert.equal(unknown.expectedUsd, null)
  assert(unknown.cacheMissUsd > 9)
  const b = estimate({
    ...plan,
    workload: { input: 5000, cached: 2300, output: 1500 },
  })
  assert(
    b.admit && b.expectedUsd < b.cacheMissUsd && b.cacheMissUsd < b.ceilingUsd,
  )
  assert.equal(b.ceilingUsd, 9 + 8 * 2 * 0.016384)
})
test("transport doubles require the exact model, bound outputs and drop private fields", async () => {
  for (const entry of [remote, local]) {
    const p = profile(entry, true)
    const send = await connect(
      p,
      new globalThis.AbortController().signal,
      async (url, request) => {
        const body = JSON.parse(request.body)
        assert(!request.headers.Authorization)
        assert.equal(request.redirect, "error")
        if (p.transport === "responses") {
          assert.equal(body.max_output_tokens, 4096)
          assert.equal(body.store, false)
          return globalThis.Response.json({
            model: p.model,
            status: "completed",
            output: [
              { type: "reasoning", summary: "private" },
              {
                type: "message",
                content: [{ type: "output_text", text: "{}" }],
              },
            ],
            usage: {
              input_tokens: 12,
              input_tokens_details: { cached_tokens: 2 },
              output_tokens: 6,
              output_tokens_details: { reasoning_tokens: 4 },
            },
          })
        }
        assert.equal(body.stream, false)
        assert.equal(body.options.num_ctx, 40960)
        return globalThis.Response.json({
          model: p.model,
          done: true,
          done_reason: "stop",
          message: { content: "{}", thinking: "private" },
          prompt_eval_count: 12,
          eval_count: 6,
        })
      },
    )
    const result = await send([])
    assert.equal(result.usage.outputTokens, 6)
    assert.equal(result.usage.cachedTokens, entry === local ? null : 2)
    assert.equal(result.usage.cacheWrites, null)
    assert(!JSON.stringify(result).includes("private"))
    const wrong = await connect(p, null, async () =>
      globalThis.Response.json({ model: "fallback" }),
    )
    await assert.rejects(wrong([]), /Unexpected model/)
  }
})
function setup(t) {
  const root = mkdtempSync(tmpdir() + "/authors-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/test"
  prepare(dir, fixture(2, 2))
  const backend = {
    validate: () => true,
    execute: (_dir, row) => ({
      matchId: row.matchId,
      bottom: row.bottom,
      top: row.top,
      day: row.day,
      stage: row.stage,
      winner: null,
    }),
    evidence(dir, row) {
      return this.execute(dir, row)
    },
    publicReplay: () => ({ events: [] }),
  }
  const s = new Season(dir, { backend })
  s.open()
  s.s.authors = { budget: estimate(plan), policy: "C" }
  for (const team of s.teams) {
    s.author(team, 1, "start")
    s.author(team, 1, "submit", { source: team + "-private" })
  }
  return s
}
test("concurrent requests reserve durably, uncertain fees stay held and never retry or reset", async (t) => {
  const s = setup(t)
  const [a, b] = s.teams
  const gate = Promise.withResolvers()
  const request = (team, p) => infer(s, team, p, () => gate.promise, [])
  const both = Promise.allSettled([
    request(a, profile(remote)),
    request(b, profile(local)),
  ])
  const stored = new Season(s.dir)
  const snapshot = balance(stored.s)
  assert.equal(snapshot.uncertainRequests, 2)
  assert.equal(snapshot.heldUsd, 0.016384)
  assert.equal(snapshot.upperUsd, s.s.authors.budget.ceilingUsd)
  gate.reject(Error("SECRET"))
  assert((await both).every((r) => r.status === "rejected"))
  assert(!JSON.stringify(s.s).includes("SECRET"))
  const resumed = new Season(s.dir)
  assert.throws(() => resumed.author(a, 1, "start"), /billing unresolved/)
  assert.equal(resumed.current[a].deadline, s.current[a].deadline)
  await assert.rejects(
    infer(resumed, a, profile(remote), () => assert.fail("Replayed"), []),
    /billing unresolved/,
  )
  assert.deepEqual(balance(resumed.s), snapshot)
  resumed.clock = () =>
    Math.max(...Object.values(resumed.current).map((t) => t.deadline))
  assert.throws(() => resumed.freeze(), /Reconcile/)
})
test("broker binds an older released revision, denies guesses, other seats, private practice and stale clients", async (t) => {
  const s = setup(t)
  const [a, b] = s.teams
  const rival = { team: b, matchId: "unknown" }
  const stale = seatTools(
    s,
    a,
    {
      signal: new globalThis.AbortController().signal,
      session: s.current[a].session,
    },
    [],
  )
  assert.throws(() => s.author(a, 1, "practice", { rival }))
  for (const team of s.teams) s.author(team, 1, "finish")
  s.freeze()
  s.play()
  rival.matchId = s.s.batch.jobs.at(-1).matchId
  assert.throws(() => s.rival(a, rival))
  const day = s.release()
  s.open()
  await assert.rejects(stale({ tool: "status" }))
  for (const team of s.teams) s.author(team, 2, "start")
  const changed = s.author(b, 2, "submit", { source: "next secret" })
  const call = (args) => s.author(a, 2, "practice", args)
  assert.throws(() => call({ opponent: changed.id }))
  assert.throws(() => call({ rival: { team: a, matchId: rival.matchId } }))
  assert.throws(() =>
    call({ rival: { team: b, matchId: day.games[0].matchId } }),
  )
  s.s.authors.policy = "A"
  assert.throws(() => call({ rival }))
  s.s.authors.policy = "C"
  const result = call({ rival })
  assert.deepEqual(
    s.current[a].practice[0].row.topRevision,
    s.current[b].incumbent,
  )
  assert(!JSON.stringify(result).includes("secret"))
  assert.throws(() => s.author(b, 2, "replay", { matchId: result.matchId }))
  assert.throws(() => s.author(a, 2, "source", { id: changed.id }))
  assert.throws(() => call({ rival: { ...rival, matchId: result.matchId } }))
  const gate = Promise.withResolvers()
  s.backend.evidence = s.backend.execute
  s.backend.execute = () => gate.promise
  const pending = call({ rival })
  assert.throws(() => call({ rival }), /Reconcile/)
  gate.reject(Error("stopped"))
  await assert.rejects(pending)
  assert.equal(s.current[a].practice.at(-1).status, "technical")
})
test("training geometry and all four canonical starts preserve IDs, bounds, perspective and determinism", () => {
  for (const stones of [
    [{ x: 12, y: 1 }],
    [{ x: 2, y: 11 }],
    [
      { x: 4, y: 3 },
      { x: 4, y: 3 },
    ],
  ])
    assert.throws(() => board(stones))
  const stones = [
    { x: 4, y: 5 },
    { x: 3, y: 2 },
  ]
  const stone = {
    selectActivations: () => ({ activationOrders: [], strategyMemory: null }),
    soldierBrain: (i) => {
      assert.equal(i.startingSide, "bottom")
      return { action: { type: "TURN_TO_STONE" }, soldierMemory: null }
    },
  }
  const slots = new Set()
  for (let ordinal = 0; ordinal < 4; ordinal++) {
    const r = simulate(stone, stone, { stones, ordinal })
    assert.deepEqual(simulate(stone, stone, { stones, ordinal }), r)
    assert.equal(r.opening.soldiers.length, 16)
    assert.equal(r.events.at(-1).type, "MATCH_ENDED")
    assert(!r.events.some((e) => e.type === "RUNTIME_VIOLATION"))
    slots.add(r.slot.bottomPlayerId + r.slot.initialInitiativePlayerId)
  }
  assert.equal(slots.size, 4)
})
test("reconciliation records uncertain calls, no clock credit and rejects late asynchronous selection", async (t) => {
  const s = setup(t)
  const [a] = s.teams
  const turn = s.current[a]
  const original = turn.deadline
  assert.throws(() => s.remedy(a, 1))
  turn.launches = [{ preparing: Date.now() - 500, ready: Date.now() - 400 }]
  turn.usage.push({
    status: "outstanding",
    provider: "responses",
    costUsd: null,
    reservedUsd: 0.016384,
  })
  s.reconcile(a)
  assert.equal(turn.usage[0].status, "uncertain")
  assert.throws(() => s.remedy(a, 100000))
  assert.throws(() => s.remedy(a, 250), /Fixed window/)
  assert.equal(turn.deadline, original)
  assert.throws(() => s.remedy(a, 250))
  assert.throws(
    () => s.author(a, 1, "submit", { source: "blocked" }),
    /billing unresolved/,
  )
  const b = s.teams[1]
  const gate = Promise.withResolvers()
  s.backend.validate = () => gate.promise
  const prior = s.current[b].selected.id
  const pending = s.author(b, 1, "submit", { source: "late" })
  s.clock = () => s.current[b].deadline
  gate.resolve(true)
  await assert.rejects(pending, /expired/)
  assert.equal(s.current[b].selected.id, prior)
  assert.equal(s.current[b].submissions.at(-1).status, "late")
  assert.throws(() => s.author(b, 1, "start"), /expired/)
})

test("an optional public statement travels with the lock while the notebook stays private", async (t) => {
  const s = setup(t)
  const [team, rival] = s.teams
  const call = seatTools(
    s,
    team,
    {
      signal: new globalThis.AbortController().signal,
      session: s.current[team].session,
      snapshot: async () => ({}),
      stop: async () => {},
    },
    [],
  )
  const statement =
    "A weak flank. Shift inward. Expect more space but risk a Push. Low confidence."
  await assert.rejects(
    call({ tool: "notes", args: { statement: "🟧".repeat(126) } }),
  )
  await call({
    tool: "notes",
    args: { notebook: "private field notes", statement },
  })
  await call({ tool: "finish" })
  await assert.rejects(
    call({ tool: "notes", args: { statement: "replacement" } }),
  )
  s.author(rival, 1, "finish")
  s.freeze()
  s.play()
  s.release()
  const feed = s.feed(rival)
  assert.equal(feed[0].statements[team], statement)
  assert.doesNotMatch(
    JSON.stringify(feed),
    /private field notes|sourceHash|notebook|workspace/,
  )
})

test("edition holds longer openings and retry headroom, denies the retired snapshot", async () => {
  const { candidate, callLimit } = await import("./authors/providers.mjs")
  await assert.rejects(connect(profile(remote), null), /Retired/)
  assert.deepEqual(estimate(plan).unavailable, [hosted])
  const revised = {
    ...plan,
    days: 12,
    entries: [{ ...remote, model: candidate }, local],
    calls: 32,
    openingCalls: 64,
    retryCalls: 32,
    computeUsd: 20,
    contingencyUsd: 15,
    workload: { input: 5000, cached: 2000, output: 1200 },
  }
  const b = estimate(revised)
  assert.equal(callLimit(b, 1), 64)
  assert.equal(callLimit(b, 2), 32)
  assert.equal(b.ceilingUsd, 35 + 608 * 0.043008)
  assert.equal(b.cacheMissUsd, 35 + 608 * 0.00915)
  assert.equal(b.expectedUsd, 35 + 608 * 0.0078)
  assert(!estimate({ ...revised, contingencyUsd: 55 }).admit)
  assert.throws(() => estimate({ ...revised, openingCalls: 0 }))
})

test("only one authenticated turn can receive again after disconnect, under one reservation", async (t) => {
  const s = setup(t)
  const [a] = s.teams
  const turn = s.current[a]
  const deadline = turn.deadline
  const isolation = (s.s.authors.image = "image")
  const binding = {
    model: remote.model,
    isolation,
    session: turn.session,
    thread: "thread",
    turnId: "turn",
  }
  let reads = 0,
    reconnects = 0
  const stream = {
    identity: { ...binding },
    authenticated: true,
    receive: async () =>
      ++reads === 1
        ? { retryableDisconnect: true }
        : { text: "{}", usage: usage(200, 50, 50, 30) },
    reconnect: async (expected) => {
      assert.deepEqual(expected, binding)
      reconnects++
    },
  }
  const send = () => receiveTurn(s, a, binding, stream)
  assert.equal(await infer(s, a, profile(remote), send, []), "{}")
  assert.equal(turn.usage.length, 1)
  assert.equal(
    turn.usage[0].costUsd,
    cost(profile(remote), usage(200, 50, 50, 30)),
  )
  assert.equal(turn.deadline, deadline)
  assert.equal(reconnects, 1)
  for (const key of Object.keys(binding)) {
    const altered = {
      ...stream,
      identity: { ...binding },
      receive: async () => ({ retryableDisconnect: true }),
    }
    altered.reconnect = async () => {
      altered.identity[key] = "replacement"
    }
    await assert.rejects(receiveTurn(s, a, binding, altered), /identity/)
  }
  await assert.rejects(
    receiveTurn(s, a, binding, { ...stream, authenticated: false }),
    /identity/,
  )
  stream.receive = async () => ({ retryableDisconnect: true })
  stream.reconnect = async () => {
    s.clock = () => deadline
  }
  await assert.rejects(infer(s, a, profile(remote), send, []))
  assert.equal(turn.usage.at(-1).failure, "expired")
  assert.equal(reads, 2)
})

test("terminal provider refusal ends the turn, keeps billing evidence and never dispatches again", async (t) => {
  const s = setup(t)
  const [a] = s.teams
  const p = profile(remote, true)
  s.s.authors.budget.profiles[0] = p
  let calls = 0
  const send = await connect(p, null, async () => {
    calls++
    return globalThis.Response.json({
      model: p.model,
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "refusal", refusal: "PRIVATE_CANARY" }],
        },
      ],
      usage: {
        input_tokens: 22,
        output_tokens: 6,
        input_tokens_details: { cached_tokens: 1 },
      },
    })
  })
  await assert.rejects(infer(s, a, p, send, []), /refusal/)
  const again = new Season(s.dir)
  await assert.rejects(infer(again, a, p, send, []), /Provider turn stopped/)
  const turn = again.current[a]
  assert.equal(turn.providerStop, "refusal")
  assert.equal(turn.usage[0].status, "received")
  assert.equal(turn.usage[0].inputTokens, 22)
  assert.equal(calls, 1)
  assert.doesNotMatch(JSON.stringify(again.s), /PRIVATE_CANARY/)
})

test("lost tool reply without durable evidence stays quarantined across restarts", async (t) => {
  const s = setup(t)
  const [a] = s.teams
  const turn = s.current[a]
  await infer(
    s,
    a,
    profile(remote),
    async () => ({
      text: "{}",
      usage: { ...usage(100, 0, 2, null), secret: "PRIVATE_CANARY" },
    }),
    [],
  )
  turn.usage[0].toolStatus = "running"
  s.save()
  const next = new Season(s.dir)
  next.reconcile(a)
  next.reconcile(a)
  assert.equal(next.current[a].usage[0].toolStatus, "quarantined")
  assert.doesNotMatch(JSON.stringify(next.s), /PRIVATE_CANARY/)
  assert.equal(next.s.interventions.length, 1)
  assert.throws(
    () => next.author(a, 1, "notes", { statement: "repeat" }),
    /Unresolved/,
  )
  next.clock = () =>
    Math.max(...Object.values(s.current).map((r) => r.deadline))
  assert.throws(() => next.freeze(), /Reconcile/)
})

test("a stalled provider cannot extend the clock or settle its hold after expiry", async (t) => {
  const s = setup(t)
  const [a] = s.teams
  const turn = s.current[a]
  const gate = Promise.withResolvers()
  s.clock = () => turn.deadline - 15
  await assert.rejects(infer(s, a, profile(remote), () => gate.promise, []))
  gate.resolve({ text: "PRIVATE_CANARY", usage: usage(100, 0, 2, null) })
  const after = new Season(s.dir)
  const row = after.current[a].usage[0]
  assert.equal(row.status, "uncertain")
  assert.equal(row.failure, "expired")
  assert.equal(balance(after.s).heldUsd, row.reservedUsd)
  assert.equal(after.current[a].deadline, turn.deadline)
  assert.doesNotMatch(JSON.stringify(after.s), /PRIVATE_CANARY/)
})
