import { gzipSync } from "node:zlib"
import test from "node:test"
import assert from "node:assert/strict"
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import process from "node:process"
import { fixture } from "./format.mjs"
import { prepare, Season } from "./season.mjs"
import { recovery } from "./batch.mjs"
import { partitions, parallel } from "./parallel.mjs"
import { write, checkProjection } from "./runner.mjs"

function frozen(t) {
  const root = mkdtempSync(tmpdir() + "/batch-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/fixture"
  prepare(dir, fixture(2, 2))
  const s = new Season(dir, { backend: { validate: () => true } })
  s.open()
  for (const team of s.teams) {
    s.author(team, 1, "start")
    s.author(team, 1, "submit", { source: "private-sentinel" })
    s.author(team, 1, "finish")
  }
  s.freeze()
  const row = s.s.batch.jobs[0]
  const stem = dir + "/matches/" + row.key
  return { s, dir, row, stem, check: (list = () => []) => recovery(s, list) }
}

test("read-only inspection requires confirmed ownership, exit, idle guests and intact frozen evidence", (t) => {
  const { s, dir, row, stem, check } = frozen(t)
  const before = readFileSync(dir + "/state.json")
  assert.equal(check().next, "play")
  assert.equal(check(() => [row.key]).next, "wait")
  assert.equal(
    check(() => {
      throw Error("private-sentinel")
    }).next,
    "check-docker",
  )
  const lock = dir + "/operator.lock"
  write(lock, "malformed")
  assert.equal(check().next, "wait")
  write(lock, process.ppid)
  assert.equal(check().next, "wait")
  write(lock, 2147483646)
  assert.equal(check().next, "resume")
  unlinkSync(lock)
  const attempt = {
    status: "technical",
    error: "dispatch-or-go-verification",
    started: 100,
    ended: 120,
    exit: "exit",
    worker: 2147483646,
  }
  const log = (a) => write(stem + ".json", { row, attempts: [a] })
  for (const bad of [
    { worker: null },
    { ended: null },
    { status: "running" },
    { error: "reconstruction" },
    { exit: "unknown" },
  ]) {
    log({ ...attempt, ...bad })
    assert.equal(check().next, "restore-evidence")
  }
  log(attempt)
  const report = check()
  assert.equal(report.next, "resume")
  assert.equal(report.counts.retryable, 1)
  assert.doesNotMatch(JSON.stringify(report), /private-sentinel/)
  assert.throws(() => new Season(dir).run(row), /Confirm the technical retry/)
  assert.throws(() => s.release(), /Incomplete/)
  assert.deepEqual(readFileSync(dir + "/state.json"), before)
  write(stem + ".gz", "truncated")
  assert.equal(check().next, "restore-evidence")
  unlinkSync(stem + ".gz")
  write(stem + ".public.gz", "truncated")
  assert.equal(check().next, "restore-evidence")
  unlinkSync(stem + ".json")
  assert.equal(check().next, "restore-evidence")
  unlinkSync(stem + ".public.gz")
  write(stem + ".gz.partial", "unfinished")
  assert.equal(check().next, "restore-evidence")
  unlinkSync(stem + ".gz.partial")
  assert.throws(
    () =>
      new Season(dir).run(row, undefined, undefined, report.jobs[0].attempt),
    /Missing original attempt/,
  )
  s.s.batch.issued = [row.key]
  assert.equal(check().next, "restore-evidence")
  delete s.s.batch.issued
  unlinkSync(dir + "/objects/" + row.bottomRevision.sourceHash)
  assert.equal(check().missingSource, true)
  assert.equal(check().next, "restore-evidence")
})

test("112 starts stay singly owned, with retries restricted to unresolved slots", () => {
  const jobs = Array.from({ length: 112 }, () => ({ status: "pending" }))
  for (const width of [0, 4, Infinity, 1.5])
    assert.throws(() => partitions(jobs, width))
  const queues = partitions(jobs, 3)
  assert.deepEqual(
    queues.map((q) => q.length),
    [38, 37, 37],
  )
  assert.equal(new Set(queues.flat().map((r) => r.index)).size, 112)
  const oldCompleted = queues[2].length
  for (const { index } of queues.flat())
    jobs[index] = {
      status: index < 2 ? "retryable" : index === 111 ? "recorded" : "verified",
      attempt: index,
    }
  assert.equal(oldCompleted, 37)
  assert.deepEqual(partitions(jobs, 3), [
    [{ index: 0, permit: 0 }],
    [{ index: 1, permit: 1 }],
  ])
})

test("absent frame values serialize to null, without accepting different replay bytes", () => {
  const replay = { frames: [[1, undefined, 2]] }
  const json = '{"frames":[[1,null,2]]}'
  checkProjection(gzipSync(json), replay)
  for (const altered of [
    json + " ",
    json.replace("null", "0"),
    json.replace("null,", ""),
  ])
    assert.throws(
      () => checkProjection(gzipSync(altered), replay),
      /Conflicting/,
    )
})

test(
  "a shared outage stops dispatch, reaps workers and refuses partial release",
  { skip: process.env.CG_TEST_BATCH !== "1", timeout: 60000 },
  async (t) => {
    const { s, dir } = frozen(t)
    write(dir + "/operator.lock", String(process.pid))
    writeFileSync(dir + "/runner", "#!/bin/sh\nexit 1\n", {
      flag: "wx",
      mode: 0o700,
    })
    await assert.rejects(parallel(s, 3), /Batch incomplete/)
    const report = recovery(new Season(dir))
    assert.equal(report.next, "resume")
    assert(report.counts.retryable >= 3 && report.counts.retryable <= 5)
    assert.equal(
      report.counts.pending + report.counts.retryable,
      s.s.batch.jobs.length,
    )
    assert.equal(s.s.batch.issued.length, report.counts.retryable)
    assert.equal(report.guests, 0)
    assert.deepEqual(report.workers, [])
    await assert.rejects(parallel(s, 3), /confirm resume/)
    assert.throws(() => s.release(), /Incomplete batch/)
    assert.equal(s.s.interventions.length, 0)
  },
)
