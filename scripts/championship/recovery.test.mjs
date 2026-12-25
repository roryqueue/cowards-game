import assert from "node:assert/strict"
import { mkdtempSync, rmSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { test } from "node:test"
import { fixture } from "./format.mjs"
import { prepare, Season } from "./season.mjs"
import { write } from "./runner.mjs"
import { seatTools } from "./authors/loop.mjs"

function open(t) {
  const root = mkdtempSync(tmpdir() + "/author-test-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/fixture"
  prepare(dir, fixture(2, 2))
  const backend = { validate: () => true }
  const restart = () => new Season(dir, { backend, clock: () => 100 })
  const s = restart()
  s.open()
  const [a, b] = s.teams
  for (const team of s.teams) {
    s.author(team, 1, "start")
    s.author(team, 1, "submit", { source: "opening-" + team })
  }
  const seat = s.current[a]
  const workspace = {
    session: seat.session,
    signal: new globalThis.AbortController().signal,
    snapshot: async () => ({ "draft.ts": "replacement" }),
  }
  return {
    s,
    dir,
    backend,
    restart,
    a,
    b,
    seat,
    workspace,
    deadline: seat.deadline,
    opening: seat.selected.id,
  }
}

test("confirmed candidate failure leaves active practice and peer alone, fresh submit uses the same clock", async (t) => {
  const { s, a, b, seat, workspace, backend, opening, deadline, restart } =
    open(t)
  const other = JSON.stringify(s.current[b])
  const pending = Promise.withResolvers()
  backend.execute = () => pending.promise
  const tool = seatTools(s, a, workspace, [])
  assert.deepEqual(await tool({ tool: "practice" }), { started: true })
  const check = { tool: "candidate", args: { file: "draft.ts" } }
  backend.validate = async () => {
    throw Error("PRIVATE_CANARY")
  }
  assert.deepEqual(await tool(check), {
    error: "technical_failure",
    selected: opening,
    deadline,
  })
  assert.equal(seat.practice[0].status, "running")
  assert.equal(seat.activity.at(-1).status, "technical")
  assert.equal(restart().current[a].submissions.at(-1).status, "technical")
  assert.equal(JSON.stringify(s.current[b]), other)
  assert.doesNotMatch(JSON.stringify(s.s), /PRIVATE_CANARY/)
  pending.resolve({ matchId: seat.practice[0].row.matchId })
  assert.deepEqual(await tool({ tool: "wait" }), {
    verified: seat.practice[0].result,
  })
  assert.equal(seat.practice[0].status, "verified")
  await assert.rejects(tool({ tool: "wait" }))
  assert.throws(
    () => restart().recoverAnswer(a, seat.session, seat.practice[0].requestId),
    /No recoverable answer/,
  )
  assert.equal(seat.selections.length, 1)
  backend.validate = async () => true
  const { id } = await tool({ ...check, tool: "submit" })
  assert.notEqual(id, opening)
  assert.equal(restart().current[a].selected.id, id)
  assert.equal(seat.selections.length, 2)
  assert.equal(seat.deadline, deadline)
  assert.equal(seat.usage.length, 0)
})

test("submission failure preserves selection, reply to a last-millisecond replacement is claimed once", async (t) => {
  const { s, a, b, seat, backend, opening, deadline, restart } = open(t)
  s.clock = () => deadline - 425000
  const attempt = seat.session + "/2"
  backend.validate = async () => {
    throw Error("compiler unavailable")
  }
  await assert.rejects(
    s.author(a, 1, "submit", { source: "draft" }, attempt),
    /Author worker/,
  )
  const event = restart().current[a].activity.at(-1)
  assert.equal(event.deadline, deadline)
  assert.equal(event.accepted, opening)
  assert.equal(event.evidence, seat.submissions.at(-1).revision.sourceHash)
  assert.equal(event.requestId, attempt)
  assert.equal(event.status, "technical")
  assert.throws(
    () => s.author(a, 1, "submit", { source: "draft" }, attempt),
    /Duplicate/,
  )
  s.clock = () => deadline - 1
  backend.validate = () => true
  const requestId = seat.session + "/3"
  const entry = s.author(a, 1, "submit", { source: "final" }, requestId)
  // Lose the return after durable selection, then reload twice.
  backend.validate = () => assert.fail("Repeated validation")
  const recovered = restart()
  assert.throws(() => recovered.recoverAnswer(b, seat.session, requestId))
  assert.deepEqual(recovered.recoverAnswer(a, seat.session, requestId), {
    id: entry.id,
  })
  const again = restart()
  assert.throws(() => again.recoverAnswer(a, seat.session, requestId))
  assert.equal(again.current[a].selections.length, 2)
  assert.equal(again.current[a].selected.id, entry.id)
  assert.equal(again.current[a].deadline, deadline)
})

test("death before attempt log and interrupted compiler are terminal without redispatch or duplicate intervention", (t) => {
  const { s, backend, restart, a, seat, opening, deadline, dir } = open(t)
  const never = () => new Promise(() => {})
  backend.execute = backend.validate = never
  s.author(a, 1, "practice")
  s.author(a, 1, "candidate", { source: "draft" })
  backend.execute = backend.validate = () => assert.fail("Repeated worker")
  const recovered = restart()
  recovered.reconcile(a)
  const turn = recovered.current[a]
  assert.equal(turn.practice[0].status, "interrupted")
  assert.equal(turn.submissions.at(-1).status, "interrupted")
  assert.equal(turn.selected.id, opening)
  assert.equal(turn.deadline, deadline)
  assert.equal(turn.session, seat.session)
  const state = () => readFileSync(dir + "/state.json", "utf8")
  const saved = state()
  restart().reconcile(a)
  assert.equal(state(), saved)
  assert(turn.activity.every((e) => e.status))
})

test("ambiguous practice evidence is quarantined and blocks freeze, even after expiry", (t) => {
  const { s, backend, restart, a, seat, deadline, dir } = open(t)
  backend.execute = () => new Promise(() => {})
  s.author(a, 1, "practice")
  const stem = dir + "/matches/" + seat.practice[0].row.key
  write(stem + ".gz", "PRIVATE_CANARY")
  const recovered = restart()
  recovered.reconcile(a)
  recovered.reconcile(a)
  assert.equal(recovered.current[a].practice[0].status, "quarantined")
  assert.equal(recovered.s.interventions.length, 1)
  assert.throws(
    () => recovered.author(a, 1, "submit", { source: "new" }),
    /Unresolved/,
  )
  recovered.clock = () => deadline
  assert.throws(() => recovered.freeze(), /Reconcile/)
  assert.equal(recovered.s.releases.length, 0)
})

test("late practice and compile never become accepted evidence, even on successful returns", async (t) => {
  const { s, backend, a, seat, deadline, opening } = open(t)
  const gate = Promise.withResolvers()
  backend.execute = backend.validate = () => gate.promise
  const practice = s.author(a, 1, "practice")
  const submit = s.author(a, 1, "submit", { source: "late" })
  s.clock = () => deadline
  gate.resolve(true)
  await assert.rejects(practice, /expired/)
  await assert.rejects(submit, /expired/)
  assert.equal(seat.practice[0].status, "late")
  assert.equal(seat.practice[0].result, undefined)
  assert.equal(seat.submissions.at(-1).status, "late")
  assert.equal(seat.selected.id, opening)
  assert.deepEqual(
    seat.activity.slice(-2).map((e) => e.status),
    ["expired", "expired"],
  )
  s.freeze()
  assert(s.s.batch.jobs.every((row) => row.stage !== "practice"))
})

test("expiry records both the submit and the waiting tool without claiming delivery or needing restart", async (t) => {
  const { s, backend, a, seat, deadline, opening, workspace, restart } = open(t)
  const tool = seatTools(s, a, workspace, [])
  const gate = Promise.withResolvers()
  backend.execute = backend.validate = () => gate.promise
  const id = (n) => seat.session + "/" + n
  seat.usage.push(
    { requestId: id(1), toolStatus: "settled" },
    { requestId: id(2), toolStatus: "running" },
    { requestId: id(3), toolStatus: "running" },
  )
  await tool({ tool: "practice" }, id(1))
  const waiting = tool({ tool: "wait" }, id(2))
  const submit = s.author(a, 1, "submit", { source: "late" }, id(3))
  s.clock = () => deadline
  gate.resolve(true)
  await Promise.all([
    assert.rejects(waiting, /expired/),
    assert.rejects(submit, /expired/),
  ])
  const stored = restart().current[a]
  assert.deepEqual(
    stored.usage.map((r) => r.toolStatus),
    ["settled", "recorded", "recorded"],
  )
  assert.equal(stored.selected.id, opening)
  assert(
    stored.activity
      .filter((e) => e.status === "expired")
      .every((e) => !e.returned),
  )
  s.freeze()
})

test("offline adapter decodes one nested JSON string before the same strict seat tool", async (t) => {
  const { s, a, seat, workspace, deadline } = open(t)
  const tool = seatTools(s, a, workspace, [])
  const nested = async ({ name, arguments: input }) => {
    assert.equal(typeof input, "string")
    return tool({ tool: name, args: JSON.parse(input) })
  }
  const structured = { file: "draft.ts" }
  const prior = seat.selections.length
  await assert.rejects(nested({ name: "submit", arguments: structured }))
  await assert.rejects(nested({ name: "submit", arguments: "{" }), SyntaxError)
  await assert.rejects(
    nested({
      name: "submit",
      arguments: JSON.stringify({ ...structured, extra: 1 }),
    }),
  )
  await assert.rejects(
    tool({ tool: "submit", args: JSON.stringify(structured) }),
  )
  assert.equal(seat.selections.length, prior)
  const answer = await nested({
    name: "submit",
    arguments: JSON.stringify(structured),
  })
  assert.equal(seat.selected.id, answer.id)
  assert.equal(seat.selections.length, prior + 1)
  assert.equal(seat.deadline, deadline)
})

test("operator diagnostics contain only allowlisted reasons, measurements and confirmed bridge returns", async () => {
  const { diagnostics, toolFailure } = await import("./authors/diagnostics.mjs")
  const secret = "PRIVATE-CANARY-DO-NOT-LOG"
  const data = {
    provider: secret,
    prompt: secret,
    stderr: secret,
    reply: secret,
    source: secret,
    tool: secret,
    requestId: secret,
    token: secret,
    notes: secret,
    replay: secret,
    at: 8,
    latencyMs: 4,
    requestBytes: 50,
    responseBytes: 10,
    toolStarted: 12,
    toolMs: 3,
    toolStatus: "settled",
    status: "received",
  }
  const bad = toolFailure(new SyntaxError(secret), false)
  const schema = toolFailure(
    Object.assign(Error(secret), { code: "ERR_ASSERTION" }),
    true,
  )
  assert.equal(bad, "malformed-json")
  assert.equal(schema, "schema")
  const usage = [bad, schema, secret].map((toolReason) => ({
    ...data,
    toolReason,
  }))
  for (const failure of ["refusal", "expired", "transport", "billing", secret])
    usage.push({ ...data, toolStatus: undefined, status: "uncertain", failure })
  const activity = [
    { disposition: "invalid" },
    { workerExit: "exit" },
    { workerExit: "overflow" },
    { workerExit: secret },
    { status: "ok", returned: true },
  ].map((fields) => ({
    ...data,
    started: 10,
    ended: 11,
    action: "submit",
    worker: { bytes: 99 },
    ...fields,
  }))
  const result = diagnostics({
    days: [{ [secret]: { deadline: 100, usage, activity } }],
  })
  assert.doesNotMatch(JSON.stringify(result), new RegExp(secret))
  assert.deepEqual(
    result.map((r) => r.reason),
    [
      null,
      bad,
      null,
      schema,
      null,
      "unknown",
      "refusal",
      "deadline",
      "transport",
      "evidence-mismatch",
      "unknown",
      "strategy-invalid",
      "compiler",
      "resource-limit",
      "unknown",
      null,
    ],
  )
  assert.equal(result[1].requestBytes, 10)
  assert.equal(result[1].remainingAtStartMs, 88)
  assert.equal(result.at(-2).returned, null)
  assert.equal(result.at(-1).returned, true)
  assert.equal(result.at(-1).requestBytes, 99)
  assert.equal(result.at(-1).attempt, 5)
})
