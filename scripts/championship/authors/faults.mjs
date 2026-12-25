// Disposable worker fault injection. No provider or existing season.
import assert from "node:assert/strict"
import console from "node:console"
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import process from "node:process"
import { setTimeout as wait } from "node:timers/promises"
import { fixture } from "../format.mjs"
import { Season, prepare } from "../season.mjs"
import { build, read, write } from "../runner.mjs"
import { groupAlive, sessionIdle } from "./supervision.mjs"
import { seatTools } from "./loop.mjs"
import { imageId, supervised, Workspace } from "./workspace.mjs"

assert.match(process.env.COWARDS_PRACTICE_COMPILER_ID, /^sha256:[a-f0-9]{64}$/)
const root = mkdtempSync(tmpdir() + "/author-faults-")
const image = await imageId()
const source = readFileSync("scripts/league/example.txt", "utf8")
const replacement = source + "\n// replacement"
async function exercise(expire) {
  const dir = root + (expire ? "/expiry" : "/failure")
  prepare(dir, fixture(2, 2))
  build(dir)
  const s = new Season(dir)
  s.open()
  const [team] = s.teams
  const seat = s.current[team]
  const w = new Workspace(seat.session, image)
  const drafts = { "draft.ts": replacement }
  try {
    await w.ready(drafts)
    // Start from a previously accepted control, with only the tail of
    // the initial window left. No adjustment after start.
    const end = Date.now() + (expire ? 6000 : 120000)
    s.clock = () => end - 60000 * s.config.openingMinutes
    const { deadline } = s.author(team, 1, "start")
    s.clock = Date.now
    w.arm(deadline)
    s.backend = { validate: () => true }
    const opening = s.author(team, 1, "submit", { source })
    const backend = supervised(new Map([[seat.session, w]]))
    let snapshot
    s.backend = {
      ...backend,
      async execute(...args) {
        const answer = await backend.execute(...args)
        snapshot = read(dir + "/state.json")
        return answer
      },
    }
    const tools = seatTools(s, team, w, [])
    const submit = { tool: "submit", args: { file: "draft.ts" } }
    if (!expire) {
      // Kill before the attempt log. A new request gets a new practice ID.
      const failed = s.author(team, 1, "practice")
      const first = seat.activity.at(-1)
      process.kill(first.worker.group, "SIGKILL")
      await assert.rejects(failed, /Author worker failed/)
      assert.equal(first.status, "technical")
      assert(!existsSync(dir + "/matches/" + first.evidence + ".json"))
    }
    const practice = s.author(team, 1, "practice")
    const event = seat.activity.at(-1)
    const stem = dir + "/matches/" + event.evidence
    const check = s.author(team, 1, expire ? "submit" : "candidate", {
      source: replacement,
    })
    const candidate = seat.activity.at(-1)
    assert.throws(() => s.reconcile(team), /still running/)
    if (expire) {
      // A stopped worker cannot finish compilation before the watchdog.
      process.kill(candidate.worker.group, "SIGSTOP")
      const results = await Promise.allSettled([practice, check])
      assert(results.every((r) => r.status === "rejected"))
      assert.equal(event.status, "expired")
      assert.equal(candidate.status, "expired")
      assert.equal(seat.selected.id, opening.id)
      assert.equal(seat.practice.at(-1).result, undefined)
      assert.throws(
        () => s.author(team, 1, "select", { id: opening.id }),
        /expired/,
      )
      assert.equal(s.s.releases.length, 0)
    } else {
      // Interrupt only validation while the sibling practice owns its guests.
      for (let i = 0; i < 100 && !existsSync(stem + ".json"); i++)
        await wait(50)
      assert(existsSync(stem + ".json"))
      process.kill(candidate.worker.group, "SIGKILL")
      await assert.rejects(check, /Author worker failed/)
      assert.equal(seat.selected.id, opening.id)
      assert.equal(candidate.status, "technical")
      assert(sessionIdle(seat.session, candidate.worker.job))
      assert.equal(seat.practice.at(-1).status, "running")
      assert.deepEqual(await w.snapshot(), drafts)
      const { id } = await tools(submit)
      assert(id && id !== opening.id)
      const verified = await practice
      assert.equal(verified.stage, "practice")
      assert.equal(read(stem + ".json").attempts.length, 1)
      assert.equal(seat.selections.length, 2)
      assert.equal(seat.selected.id, id)
      // Crash boundary after durable recording, before director receipt.
      // Restore the persisted pending snapshot, never the executable.
      assert.equal(snapshot.days[0][team].practice.at(-1).status, "running")
      write(dir + "/state.json", snapshot)
      rmSync(dir + "/runner")
      await w.stop()
      const recovered = new Season(dir)
      recovered.reconcile(team)
      recovered.reconcile(team)
      const reply = recovered.recoverAnswer(team, seat.session, event.requestId)
      assert.deepEqual(reply, { verified })
      assert.throws(() =>
        recovered.recoverAnswer(team, seat.session, event.requestId),
      )
      assert.equal(read(stem + ".json").attempts.length, 1)
      assert.equal(recovered.current[team].selected.id, id)
    }
    assert.equal(seat.deadline, deadline)
    assert.equal(seat.usage.length, 0)
    assert(
      !groupAlive(event.worker.group) && !groupAlive(candidate.worker.group),
    )
  } finally {
    await w.stop()
  }
  assert(sessionIdle(seat.session))
  console.log(
    expire
      ? "Both expired and cleaned up"
      : "Interrupted checks recovered, one practice verified, answer claimed once",
  )
}

try {
  await exercise(false)
  await exercise(true)
} finally {
  rmSync(root, { recursive: true, force: true })
}
