import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { test } from "node:test"
import { fixture } from "./format.mjs"
import { prepare, Season } from "./season.mjs"
import { split } from "./authors/comparison.mjs"
import { run, wave } from "./authors/loop.mjs"
import {
  estimate,
  balance,
  connect,
  infer,
  reserve,
  receiveTurn,
  usage,
} from "./authors/providers.mjs"
import {
  allowance,
  bindWindows,
  charge,
  closeSupport,
  reconcileHold,
  supportWindow,
  version,
} from "./authors/window-budget.mjs"

const cheap = { inputNano: 50, outputNano: 300, fixedNano: 100 }
const exact = {
  inputNano: 1,
  outputNano: 1,
  fixedNano: 284360189 - 32768 - 4096,
}
function plan(rate = cheap, n = 2, days = 2) {
  return {
    version,
    days,
    fixture: true,
    entries: fixture(n, days).teams.map(({ model }) => ({
      model,
      transport: "responses",
      rate,
    })),
  }
}
function setup(t, rate = cheap) {
  const root = mkdtempSync(tmpdir() + "/windows-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/case"
  prepare(dir, fixture(2, 2))
  let now = 100
  const backend = {
    validate: () => true,
    execute: (_dir, { matchId, bottom, top, day, stage }) => ({
      matchId,
      bottom,
      top,
      day,
      stage,
      winner: null,
    }),
    evidence(dir, row) {
      return this.execute(dir, row)
    },
    publicReplay: () => ({ events: [] }),
  }
  const restart = () => new Season(dir, { backend, clock: () => now })
  const s = restart()
  const budget = estimate(plan(rate))
  bindWindows(s, budget)
  const [a, b] = s.teams
  const [p, q] = budget.profiles
  function open(submit = true) {
    s.open()
    for (const team of s.teams) {
      s.author(team, s.day, "start")
      if (submit) s.author(team, s.day, "submit", { source: team + "-private" })
    }
  }
  return {
    s,
    restart,
    advance: (ms) => {
      now += ms
    },
    a,
    b,
    p,
    q,
    open,
  }
}
const reply = () => ({
  text: '{"tool":"status"}',
  usage: usage(5000, 500, 1200, 900),
})
const full = () => ({ text: "{}", usage: usage(32768, 0, 4096, null) })

test("window-v1 accepts only bounded simulated pricing and the fixed edition policy", async (t) => {
  const e = estimate(plan(cheap, 8, 12))
  assert.deepEqual(
    [e.calls, e.openingCalls, e.ceilingUsd, e.admit],
    [32, 64, 85.4, true],
  )
  for (const invalid of [
    { fixture: false },
    { version: "unknown" },
    { calls: 33 },
    { policy: "C" },
    { openingCalls: 65 },
    { days: 12 },
  ]) {
    assert.throws(() => estimate({ ...plan(), ...invalid }))
  }
  for (const rate of [
    { fixedNano: -1 },
    { outputNano: 0 },
    { fixedNano: 1.5 },
    { inputNano: 1e12 },
    { unpriced: 1 },
  ]) {
    assert.throws(() => estimate(plan({ ...cheap, ...rate })))
  }
  const { s, open, p, a } = setup(t)
  open()
  await assert.rejects(wave(s, plan()))
  await assert.rejects(connect(p, null))
  assert.throws(() => s.remedy(a, 1))
  assert.throws(() => s.observe(a, { costUsd: 0 }))
  await assert.rejects(infer(s, a, p, reply, ["💡".repeat(6200)]))
  assert.equal(s.current[a].usage.length, 0)
})

test("exact cap includes fixed charge and fee, one nanodollar over shrinks output on both transports", async (t) => {
  const { s, p } = setup(t, exact)
  const turn = supportWindow(s, "trial", 1, p)
  assert.equal(charge(exact, 32768, 4096), 300000000)
  await infer(s, turn, p, full, [])
  assert.equal(balance(s.s).knownFeesUsd, 0.3)
  await assert.rejects(infer(s, turn, p, reply, []), /exhausted/)
  closeSupport(s, turn)
  const rate = { ...exact, fixedNano: exact.fixedNano + 1 }
  assert.equal(charge(rate, 32768, 4096), 300000001)
  for (const [i, transport] of ["responses", "ollama"].entries()) {
    const profile = estimate({
      ...plan(rate),
      entries: plan(rate).entries.map((e) => ({
        ...e,
        transport,
        digest: "test",
      })),
    }).profiles[0]
    const w = supportWindow(s, "trial", 3 + 2 * i, profile)
    const send = await connect(profile, null, async (_, req) => {
      const body = JSON.parse(req.body)
      assert.equal(body.max_output_tokens ?? body.options.num_predict, 4095)
      assert(!req.headers.Authorization)
      return globalThis.Response.json(
        transport === "responses"
          ? {
              model: p.model,
              status: "completed",
              output: [
                {
                  type: "message",
                  content: [{ type: "output_text", text: "{}" }],
                },
              ],
              usage: {
                input_tokens: 32768,
                output_tokens: 4095,
                output_tokens_details: { reasoning_tokens: 4000 },
              },
            }
          : {
              model: p.model,
              done: true,
              done_reason: "stop",
              message: { content: "{}" },
              prompt_eval_count: 32768,
              eval_count: 4095,
            },
      )
    })
    await infer(s, w, profile, send, [])
    assert.equal(w.usage[0].costNano, 300000000)
    closeSupport(s, w)
  }
})

test("trial pairs, identities and technical slots persist in one edition ledger, never renewing time or funds", async (t) => {
  const { s, p, q, restart, advance, a } = setup(t)
  assert.throws(() => supportWindow(s, "trial", 2, p))
  for (const [kind, n] of [
    ["trial", 41],
    ["identity", 9],
    ["technical", 9],
  ])
    assert.throws(() => supportWindow(s, kind, n, p))
  const first = supportWindow(s, "trial", 1, p)
  await infer(s, first, p, reply, [])
  assert.throws(() => s.open(), /Close/)
  assert.throws(() => supportWindow(s, "trial", 2, p))
  closeSupport(s, first)
  assert.throws(() => supportWindow(s, "trial", 2, q))
  assert.throws(() => supportWindow(s, "identity", 1, q))
  const second = supportWindow(s, "trial", 2, p)
  assert.equal(allowance(second, p.rate).remainingNano, 300000000)
  advance(900000)
  await assert.rejects(infer(s, second, p, reply, []), /expired/)
  closeSupport(s, second)
  const resumed = restart()
  const old = supportWindow(resumed, "trial", 1, p)
  assert.deepEqual(old, first)
  await assert.rejects(infer(resumed, old, p, reply, []), /Locked/)
  for (const kind of ["identity", "technical"]) {
    const w = supportWindow(resumed, kind, 1, p)
    await infer(resumed, w, p, reply, [])
    closeSupport(resumed, w)
  }
  resumed.open()
  const opening = resumed.current[a]
  assert.equal(allowance(opening, p.rate).remainingNano, 600000000)
  assert.throws(() => supportWindow(resumed, "trial", 3, p))
  const cost = charge(cheap, 5000, 1200) * 3
  assert.equal(balance(resumed.s).knownFeesUsd, cost / 1e9)
  assert.equal(
    balance(resumed.s).upperUsd,
    (85400000000 - 1200000000 + cost) / 1e9,
  )
})

test("two simultaneous seats durably hold separate envelopes and release only verified savings", async (t) => {
  const { s, p, q, a, b, open, restart } = setup(t)
  open()
  const gate = Promise.withResolvers()
  const send = () => gate.promise
  const both = Promise.all([infer(s, a, p, send, []), infer(s, b, q, send, [])])
  const snapshot = balance(restart().s)
  assert.equal(new Set(snapshot.pending.map((r) => r.requestId)).size, 2)
  assert.equal(snapshot.heldUsd, (2 * charge(cheap, 32768, 4096)) / 1e9)
  await assert.rejects(infer(s, a, p, reply, []), /pending/)
  gate.resolve(reply())
  await both
  assert.equal(balance(restart().s).heldUsd, 0)
  assert.equal(balance(s.s).knownFeesUsd, (2 * charge(cheap, 5000, 1200)) / 1e9)
  assert.equal(
    allowance(s.current[a], cheap).remainingNano,
    600000000 - charge(cheap, 5000, 1200),
  )
})

test("crash before dispatch or after send blocks the whole field through restart until a single verified receipt", async (t) => {
  const { s, p, q, a, b, open, restart, advance } = setup(t)
  open()
  const row = reserve(s, a, p)
  const receipt = { requestId: row.requestId, notBilled: true }
  const resumed = restart()
  await assert.rejects(infer(resumed, b, q, reply, []), /Reconcile/)
  assert.throws(() => reconcileHold(resumed, receipt))
  resumed.reconcile(a)
  assert.throws(() => resumed.freeze(), /Reconcile/)
  assert.throws(() =>
    reconcileHold(resumed, { ...receipt, requestId: "other" }),
  )
  assert.throws(() => reconcileHold(resumed, { ...receipt, inputTokens: 1 }))
  reconcileHold(resumed, receipt)
  assert.throws(() => reconcileHold(resumed, receipt))
  advance(500)
  assert.equal(resumed.author(a, 1, "start").deadline, s.current[a].deadline)
  await assert.rejects(
    infer(
      resumed,
      a,
      p,
      () => {
        throw Error("SECRET")
      },
      [],
    ),
    /interrupted/,
  )
  const again = restart()
  assert(!JSON.stringify(again.s).includes("SECRET"))
  const { pending, heldUsd } = balance(again.s)
  assert.equal(heldUsd, row.reservedNano / 1e9)
  assert.notEqual(pending[0].requestId, row.requestId)
  const billed = {
    requestId: pending[0].requestId,
    inputTokens: 5000,
    outputTokens: 1200,
  }
  for (const bad of [
    { inputTokens: -1 },
    { outputTokens: 4097 },
    { outputTokens: 1.5 },
    { fee: 5 },
  ]) {
    assert.throws(() => reconcileHold(again, { ...billed, ...bad }))
  }
  assert.equal(balance(again.s).heldUsd, heldUsd)
  reconcileHold(again, billed)
  assert.throws(() => reconcileHold(restart(), billed))
  assert.equal(allowance(again.current[a], cheap).remainingCalls, 62)
  assert.equal(
    balance(restart().s).knownFeesUsd,
    charge(cheap, 5000, 1200) / 1e9,
  )
})

test("missing, inconsistent and over-limit telemetry retain the full hold without a retry", async (t) => {
  const rate = { ...exact, fixedNano: exact.fixedNano + 1 }
  const { s, p, restart } = setup(t, rate)
  const w = supportWindow(s, "identity", 1, p)
  for (const result of [
    full(),
    { text: "{}" },
    ...[
      { reasoningTokens: 1201 },
      { cachedTokens: 6000 },
      { extraFee: 1 },
      { inputTokens: 0 },
    ].map((extra) => ({ text: "{}", usage: { ...reply().usage, ...extra } })),
  ]) {
    await assert.rejects(
      infer(s, w, p, () => result, []),
      /incompatible/,
    )
    const { heldUsd, pending } = balance(restart().s)
    assert.equal(heldUsd, 0.3)
    await assert.rejects(infer(s, w, p, reply, []), /Reconcile/)
    assert.throws(() => closeSupport(s, w))
    reconcileHold(s, { requestId: pending[0].requestId, notBilled: true })
  }
})

function space(turn) {
  return {
    session: turn.session,
    signal: new globalThis.AbortController().signal,
    arm: (deadline) => assert.equal(deadline, turn.deadline),
  }
}
test("packets show all three limits, call exhaustion retains the latest selection and day two has no rollover", async (t) => {
  const { s, p, a, b, open } = setup(t)
  open()
  for (const day of [1, 2]) {
    const w = s.current[a]
    const expected = day === 1 ? 64 : 32
    const selection = w.selected
    let calls = 0
    await run(s, a, p, space(w), [], (messages) => {
      const packet = JSON.parse(messages.at(-1).content)
      assert.equal(packet.remaining, expected - calls)
      assert.equal(
        packet.remainingUsd,
        ((day === 1 ? 600000000 : 300000000) -
          calls * charge(cheap, 5000, 1200)) /
          1e9,
      )
      assert.equal(packet.maxOutputTokens, 4096)
      assert.equal(packet.seconds, day === 1 ? 1800 : 900)
      calls++
      return reply()
    })
    assert.equal(calls, expected)
    assert.equal(w.selected.id, selection.id)
    assert.equal(w.locked, s.clock())
    s.author(b, day, "finish")
    s.freeze()
    if (day === 1) {
      s.play()
      s.release()
      assert.throws(() => split(s), /Cannot fork/)
      s.open()
      s.author(a, 2, "start")
      s.author(b, 2, "start")
    }
  }
})

test("in-flight response on expiry is billed but cannot run a tool or supply a missing opening", async (t) => {
  const { s, p, a, open, advance } = setup(t)
  open(false)
  const w = s.current[a]
  await assert.rejects(
    run(s, a, p, space(w), [], () => {
      advance(1800000)
      return reply()
    }),
    /expired/,
  )
  assert.equal(w.usage[0].status, "received")
  assert.equal(w.usage[0].tool, undefined)
  assert.throws(() => s.freeze(), /Missing opening/)
})

test("failed persistence never sends an unreserved call and never loses an unsettled dispatch", async (t) => {
  const { s, p, a, open, restart } = setup(t)
  open()
  let calls = 0
  const fail = () => {
    throw Error("write failed")
  }
  s.save = fail
  const send = () => {
    calls++
    return reply()
  }
  await assert.rejects(infer(s, a, p, send, []), /write failed/)
  assert.equal(calls, 0)
  const resumed = restart()
  assert.equal(resumed.current[a].usage.length, 0)
  await assert.rejects(
    infer(
      resumed,
      a,
      p,
      () => {
        assert.equal(balance(restart().s).pending.length, 1)
        resumed.save = fail
        return send()
      },
      [],
    ),
    /write failed/,
  )
  const recovered = restart()
  assert.equal(balance(recovered.s).pending.length, 1)
  await assert.rejects(infer(recovered, a, p, send, []), /Reconcile/)
  assert.equal(calls, 1)
})

test("spending the opening allowance locks immediately and unused calls cannot purchase another turn", async (t) => {
  const { s, p, a, open, restart } = setup(t, exact)
  open()
  const w = s.current[a]
  await run(s, a, p, space(w), [], full)
  assert.equal(w.usage.length, 2)
  assert.equal(w.locked, s.clock())
  const resumed = restart()
  assert.equal(balance(resumed.s).knownFeesUsd, 0.6)
  assert.throws(() => resumed.author(a, 1, "start"), /Locked/)
  await assert.rejects(infer(resumed, a, p, reply, []), /Locked/)
})

test("metered response doubles reject unpriced charges and inconsistent token totals", async (t) => {
  const { s, a, p, open } = setup(t)
  open()
  for (const extra of [
    { total_tokens: 9 },
    { service_fee: 1 },
    { output_tokens_details: { reasoning_tokens: 3 } },
  ]) {
    const send = await connect(p, null, async () =>
      globalThis.Response.json({
        model: p.model,
        status: "completed",
        output: [
          { type: "message", content: [{ type: "output_text", text: "{}" }] },
        ],
        usage: { input_tokens: 10, output_tokens: 2, ...extra },
      }),
    )
    await assert.rejects(infer(s, a, p, send, []), /incompatible/)
    const [pending] = balance(s.s).pending
    assert.equal(pending.reservedNano, charge(cheap, 32768, 4096))
    reconcileHold(s, {
      requestId: pending.requestId,
      inputTokens: 10,
      outputTokens: 2,
    })
  }
})

test("a metered refusal stays terminal even after its disputed receipt settles", async (t) => {
  const { s, p, a, open, restart } = setup(t)
  open()
  const send = await connect(p, null, async () =>
    globalThis.Response.json({
      model: p.model,
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "refusal", refusal: "PRIVATE_CANARY" }],
        },
      ],
      usage: { input_tokens: 5000, output_tokens: 1200, service_fee: 1 },
    }),
  )
  await assert.rejects(infer(s, a, p, send, []), /refusal/)
  const resumed = restart()
  const seat = resumed.current[a]
  assert.equal(seat.providerStop, "refusal")
  assert.equal(balance(resumed.s).heldUsd, charge(cheap, 32768, 4096) / 1e9)
  const [row] = seat.usage
  reconcileHold(resumed, {
    requestId: row.requestId,
    inputTokens: 5000,
    outputTokens: 1200,
  })
  await assert.rejects(infer(resumed, a, p, reply, []), /stopped/)
  assert.equal(seat.usage.length, 1)
  assert.equal(row.costNano, charge(cheap, 5000, 1200))
  assert.doesNotMatch(JSON.stringify(resumed.s), /PRIVATE_CANARY/)
})

test("one authenticated reconnect pays once and a live reservation cannot be reconciled", async (t) => {
  const { s, p, a, open, restart } = setup(t)
  open()
  const seat = s.current[a]
  const binding = {
    model: p.model,
    session: seat.session,
    thread: "thread",
    turnId: "turn",
    isolation: "image",
  }
  s.s.authors.image = binding.isolation
  let reads = 0
  const stream = {
    identity: binding,
    authenticated: true,
    receive: async () =>
      ++reads === 1 ? { retryableDisconnect: true } : reply(),
    reconnect: async () =>
      assert.deepEqual(
        balance(restart().s).pending.map((r) => r.requestId),
        [seat.session + "/1"],
      ),
  }
  const work = infer(s, a, p, () => receiveTurn(s, a, binding, stream), [])
  try {
    assert.throws(() => s.reconcile(a), /still running/)
  } finally {
    await work
  }
  assert.equal(reads, 2)
  assert.equal(seat.usage.length, 1)
  assert.equal(seat.usage[0].costNano, charge(cheap, 5000, 1200))
  assert.equal(balance(restart().s).heldUsd, 0)
})

test("lost submission answer respects pending nanodollar holds and never recharges or reselects", async (t) => {
  const { s, p, a, open, restart } = setup(t)
  open()
  const seat = s.current[a]
  await infer(s, a, p, reply, [])
  const [row] = seat.usage
  row.toolStatus = "running"
  const entry = s.author(
    a,
    1,
    "submit",
    { source: "new revision" },
    row.requestId,
  )
  assert.equal(row.toolStatus, "recorded")
  const pending = reserve(s, a, p)
  const resumed = restart()
  resumed.reconcile(a)
  const claim = () => resumed.recoverAnswer(a, seat.session, row.requestId)
  assert.throws(claim, /billing|Reconcile/)
  reconcileHold(resumed, { requestId: pending.requestId, notBilled: true })
  const before = balance(resumed.s)
  assert.deepEqual(claim(), { id: entry.id })
  const again = restart()
  assert.throws(() => again.recoverAnswer(a, seat.session, row.requestId))
  assert.deepEqual(balance(again.s), before)
  assert.equal(before.knownFeesUsd, charge(cheap, 5000, 1200) / 1e9)
  assert.equal(again.current[a].selections.length, 2)
  assert.equal(again.current[a].deadline, seat.deadline)
  assert.equal(allowance(again.current[a], p.rate).remainingCalls, 62)
})

test("settling a transport charge cannot silently reopen a stopped metered seat or support slot", async (t) => {
  const { s, p, a, open } = setup(t)
  const slot = supportWindow(s, "identity", 1, p)
  for (const turn of [slot, a]) {
    if (turn === a) open()
    await assert.rejects(
      infer(
        s,
        turn,
        p,
        () => {
          throw Error("PRIVATE_CANARY")
        },
        [],
      ),
      /interrupted/,
    )
    const [pending] = balance(s.s).pending
    reconcileHold(s, {
      requestId: pending.requestId,
      inputTokens: 5000,
      outputTokens: 1200,
    })
    await assert.rejects(infer(s, turn, p, reply, []), /stopped/)
    if (turn === slot) closeSupport(s, slot)
  }
  assert.equal(balance(s.s).knownFeesUsd, (2 * charge(cheap, 5000, 1200)) / 1e9)
  assert.doesNotMatch(JSON.stringify(s.s), /PRIVATE_CANARY/)
})

test("a live peer does not block reply recovery and a stopped adapter cannot look like a receipt error", async (t) => {
  const { s, p, q, a, b, open } = setup(t)
  open()
  const seat = s.current[a]
  await infer(s, a, p, reply, [])
  const [row] = seat.usage
  row.toolStatus = "running"
  const entry = s.author(a, 1, "submit", { source: "candidate" }, row.requestId)
  const gate = Promise.withResolvers()
  const other = infer(s, b, q, () => gate.promise, [])
  try {
    assert.deepEqual(s.recoverAnswer(a, seat.session, row.requestId), {
      id: entry.id,
    })
  } finally {
    gate.resolve(reply())
    await other
  }
  await assert.rejects(
    infer(s, a, p, () => assert.fail("private adapter failure"), []),
    /interrupted/,
  )
  const [pending] = balance(s.s).pending
  reconcileHold(s, { requestId: pending.requestId, notBilled: true })
  await assert.rejects(infer(s, a, p, reply, []), /stopped/)
  assert.equal(seat.usage.at(-1).failure, "transport")
  assert.equal(balance(s.s).knownFeesUsd, (2 * charge(cheap, 5000, 1200)) / 1e9)
})

test("technical rejection permits a fresh metered submission only within the original allowance", async (t) => {
  for (const rate of [cheap, exact]) {
    const { s, a, b, p, open, restart } = setup(t, rate)
    open()
    const seat = s.current[a]
    const other = JSON.stringify(s.current[b])
    const { deadline } = seat
    const incumbent = seat.selected.id
    const w = {
      ...space(seat),
      snapshot: async () => ({ "draft.ts": "draft" }),
      stop: async () => {},
    }
    const exhausted = rate === exact
    const submit = { tool: "submit", args: { file: "draft.ts" } }
    const steps = exhausted
      ? [{ tool: "status" }, submit]
      : [submit, submit, { tool: "finish" }]
    let checks = 0
    s.backend.validate = async () => {
      if (++checks === 1) throw Error("PRIVATE_CANARY")
      return true
    }
    const packet = []
    await run(s, a, p, w, [], (messages) => {
      packet.push(JSON.parse(messages.at(-1).content))
      const tool = steps[packet.length - 1]
      assert(tool, "Unexpected extra call")
      return { ...full(), text: JSON.stringify(tool) }
    })
    const stored = restart().current[a]
    const calls = packet.length
    assert.equal(checks, exhausted ? 1 : 2)
    assert.equal(calls, exhausted ? 2 : 3)
    assert.equal(stored.usage.length, calls)
    assert.equal(stored.deadline, deadline)
    assert.equal(stored.locked, s.clock())
    const failed = stored.usage[exhausted ? 1 : 0]
    assert.equal(failed.toolError, "technical_failure")
    assert.equal(stored.submissions[1].requestId, failed.requestId)
    assert.equal(stored.submissions[1].status, "technical")
    assert.equal(balance(s.s).heldUsd, 0)
    assert.equal(
      balance(s.s).knownFeesUsd,
      (calls * charge(rate, 32768, 4096)) / 1e9,
    )
    assert.equal(JSON.stringify(s.current[b]), other)
    assert.doesNotMatch(JSON.stringify(stored), /PRIVATE_CANARY/)
    if (exhausted) {
      assert.equal(stored.selected.id, incumbent)
      assert.equal(stored.selections.length, 1)
    } else {
      assert.deepEqual(packet[1].feedback, {
        error: "technical_failure",
        selected: incumbent,
        deadline,
      })
      assert.notEqual(stored.selected.id, incumbent)
      assert.equal(stored.selections.length, 2)
      assert.equal(stored.submissions[2].requestId, stored.usage[1].requestId)
    }
  }
})
