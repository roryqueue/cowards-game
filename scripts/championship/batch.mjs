// Read only. Safe to inspect while a separate director owns the lock.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import process from "node:process"
import { groupAlive } from "./authors/supervision.mjs"
import { read, checkRecording } from "./runner.mjs"
import { digest } from "./format.mjs"
import { requireSettled } from "./authors/window-budget.mjs"

export function owner(dir) {
  const path = dir + "/operator.lock"
  if (!existsSync(path)) return null
  try {
    const pid = read(path)
    assert(Number.isSafeInteger(pid) && pid > 1)
    try {
      process.kill(pid, 0)
      return { pid, active: true }
    } catch (error) {
      if (error.code === "ESRCH") return { pid, active: false }
    }
  } catch {
    /* Unknown owners block recovery. */
  }
  return { pid: null, active: true }
}

export function guestKeys() {
  const output = execFileSync(
    "docker",
    [
      "ps",
      "-a",
      "--filter",
      "label=cg.match",
      "--format",
      '{{.Label "cg.match"}}',
    ],
    { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] },
  )
  return output.trim().split(/\s+/).filter(Boolean)
}

function inspect(season, row, files, guests) {
  const job = {
    key: row.key,
    attempts: 0,
    phase: "dispatch",
    guests: guests.filter((k) => k === row.key).length,
  }
  try {
    const raw = files.has(row.key + ".gz")
    const projected = files.has(row.key + ".public.gz")
    if (!files.has(row.key + ".json")) {
      assert(!raw && !projected && !season.s.batch.issued?.includes(row.key))
      return { ...job, status: job.guests ? "busy" : "pending" }
    }
    const log = read(season.dir + "/matches/" + row.key + ".json")
    assert.deepEqual(log.row, row)
    assert(Array.isArray(log.attempts) && log.attempts.length)
    job.attempts = log.attempts.length
    const last = log.attempts.at(-1)
    job.history = log.attempts.map((a, i) => ({
      number: i + 1,
      requestBytes: Number.isSafeInteger(a.bytes) ? a.bytes : null,
      elapsedMs: Number.isSafeInteger(a.ended - a.started)
        ? a.ended - a.started
        : null,
      exit: ["success", "exit", "signal", "launch"].includes(a.exit)
        ? a.exit
        : "unknown",
      status: ["verified", "running", "technical", "interrupted"].includes(
        a.status,
      )
        ? a.status
        : "unknown",
    }))
    assert(
      log.attempts
        .slice(0, -1)
        .every((a) => ["technical", "interrupted"].includes(a.status)),
    )
    if (
      job.guests ||
      (last.status !== "verified" &&
        !(last.worker === process.pid && last.exit === "launch") &&
        last.worker &&
        groupAlive(last.worker))
    )
      return { ...job, status: "busy" }
    if (raw) {
      job.phase = "reconstruction"
      const board = season.boards.find((b) => b.id === row.arena)
      checkRecording(season.dir, row, board)
      if (log.verified) return { ...job, status: "verified", phase: "complete" }
      assert(
        !log.recording &&
          !log.result &&
          ["running", "technical", "interrupted"].includes(last.status),
      )
      return { ...job, status: "recorded", phase: "projection" }
    }
    assert(!projected && !log.verified && !log.result && !log.recording)
    assert(
      last.status === "technical" &&
        last.error === "dispatch-or-go-verification" &&
        Number.isFinite(last.started) &&
        last.ended >= last.started &&
        Number.isFinite(last.ended) &&
        Number.isSafeInteger(last.worker) &&
        last.worker > 1 &&
        ["launch", "signal", "exit"].includes(last.exit),
    )
    return {
      ...job,
      status: "retryable",
      phase: "dispatch-or-go-verification",
      attempt: digest(last),
    }
  } catch {
    return { ...job, status: "quarantined", phase: "evidence-mismatch" }
  }
}

export function recovery(season, list = guestKeys) {
  const { s, dir } = season
  assert(["frozen", "verified"].includes(s.stage), "No frozen batch")
  season.checkBatch()
  const lock = owner(dir)
  const workers = (s.batch.workers ?? []).filter(groupAlive)
  const files = new Set(readdirSync(dir + "/matches"))
  const keys = new Set(s.batch.jobs.map((row) => row.key))
  const partial = [...files].some((f) => {
    const [key] = f.split(".")
    return (
      f.startsWith(".recording-") ||
      (keys.has(key) &&
        ![".json", ".gz", ".public.gz"].includes(f.slice(key.length)))
    )
  })
  let missingSource = false
  try {
    for (const hash of new Set(
      s.batch.jobs.flatMap((row) => [
        row.bottomRevision.sourceHash,
        row.topRevision.sourceHash,
      ]),
    ))
      season.load(hash)
  } catch {
    missingSource = true
  }
  let guests
  try {
    guests = list()
  } catch {
    guests = null
  }
  const jobs = s.batch.jobs.map((row) =>
    inspect(season, row, files, guests ?? []),
  )
  const counts = {}
  for (const job of jobs) counts[job.status] = (counts[job.status] ?? 0) + 1
  let settled = true
  try {
    requireSettled(s)
  } catch {
    settled = false
  }
  let next = s.stage === "verified" ? "release" : "play"
  if (lock?.active === false || counts.retryable || counts.recorded)
    next = "resume"
  if (
    partial ||
    missingSource ||
    counts.quarantined ||
    (s.stage === "verified" && counts.verified !== jobs.length)
  )
    next = "restore-evidence"
  if (!settled) next = "settle-holds"
  if (!guests) next = "check-docker"
  if (
    workers.length ||
    counts.busy ||
    (lock?.active && lock.pid !== process.pid)
  )
    next = "wait"
  return {
    batch: s.batch.id,
    stage: s.stage,
    lock,
    workers,
    guests: guests ? jobs.reduce((n, j) => n + j.guests, 0) : null,
    partial,
    missingSource,
    counts,
    next,
    jobs,
  }
}
