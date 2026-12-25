import assert from "node:assert/strict"
import { execFileSync, fork } from "node:child_process"
import process from "node:process"
import { read, restoreRecording } from "./runner.mjs"
import { Season } from "./season.mjs"
import { requireSpace } from "./checkpoint.mjs"
import { recovery } from "./batch.mjs"

// Static partitions, one owner per start. A failed slot cannot strand the
// rest of its partition. Stop assigning work on a shared failure.
export function partitions(jobs, width) {
  assert(
    Number.isSafeInteger(width) && width >= 1 && width <= 3,
    "Choose one to three workers",
  )
  const parts = Array.from({ length: width }, () => [])
  for (const [index, job] of jobs.entries()) {
    if (job.status === "pending" || job.status === "retryable")
      parts[index % width].push({ index, permit: job.attempt })
  }
  return parts.filter((p) => p.length)
}

function infrastructureReady() {
  try {
    execFileSync(
      "docker",
      [
        "image",
        "inspect",
        process.env.COWARDS_PRACTICE_COMPILER_ID ??
          "cowards-practice-compiler:v4.0.0",
        "cowards-practice-runtime:v4.0.0",
      ],
      { timeout: 15000, stdio: "ignore" },
    )
    return true
  } catch {
    return false
  }
}

export async function parallel(season, width, { resume = false } = {}) {
  const report = recovery(season)
  assert.equal(report.lock?.pid, process.pid, "Director lock required")
  assert(
    ["play", "release", "resume"].includes(report.next),
    "Recovery blocked. Inspect recovery.",
  )
  assert(
    report.next !== "resume" || resume,
    "Inspect recovery and confirm resume",
  )
  const batch = season.s.batch
  const queues = partitions(report.jobs, width)
  const retry = report.jobs.filter((j) => j.status === "retryable")
  if (queues.length) {
    // Estimate only. Actual Chronicle size varies with play.
    requireSpace(season.dir, queues.flat().length * 2 * 1024 * 1024)
    assert(
      infrastructureReady(),
      "Restore the pinned local images before dispatch",
    )
  }
  for (const [i, job] of report.jobs.entries()) {
    if (job.status !== "recorded") continue
    const row = batch.jobs[i]
    restoreRecording(
      season.dir,
      row,
      season.boards.find((b) => b.id === row.arena),
      season.clock,
    )
  }
  if (!queues.length) {
    delete batch.workers
    return season.verifyBatch()
  }

  // A crash before dispatch must not duplicate a persisted intervention.
  const authorized = new Set(
    season.s.interventions
      .filter((e) => e.batch === batch.id && e.reason === "technical-retry")
      .flatMap((e) => e.attempts?.map((a) => a.key + a.attempt) ?? []),
  )
  const fresh = retry.filter((j) => !authorized.has(j.key + j.attempt))
  if (fresh.length) {
    season.s.interventions.push({
      reason: "technical-retry",
      batch: batch.id,
      day: season.day,
      at: season.clock(),
      attempts: fresh.map(({ key, attempt, attempts }) => ({
        key,
        attempt,
        number: attempts,
      })),
    })
    season.save()
  }
  let failureStreak = 0
  let stopped = false,
    failed = 0
  const workers = []
  const begin = []
  const exits = []
  try {
    for (const queue of queues) {
      const child = fork(import.meta.filename, [season.dir], {
        detached: true,
        execArgv: ["--import", "tsx"],
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      })
      workers.push(child)
      const send = () => {
        if (!child.connected) return
        if (stopped || !queue.length) child.disconnect()
        else {
          const work = queue.shift()
          // A missing receipt after ownership was assigned is ambiguous.
          const key = batch.jobs[work.index].key
          batch.issued ??= []
          if (!batch.issued.includes(key)) {
            batch.issued.push(key)
            season.save()
          }
          child.send(work)
        }
      }
      child.on("message", (result) => {
        if (result === "technical") {
          failed++
          if (++failureStreak >= 3) stopped = true
        } else if (result === "verified") failureStreak = 0
        else stopped = true
        send()
      })
      child.on("error", () => {
        stopped = true
      })
      // Disconnecting the IPC channel can suppress close. The process
      // exit still fires, except on a failed spawn with no child PID.
      exits.push(
        new Promise((done) => {
          if (!child.pid) {
            stopped = true
            child.once("error", done)
            return
          }
          child.once("exit", (code) => {
            if (code !== 0 || queue.length) stopped = true
            done()
          })
        }),
      )
      begin.push(send)
    }
    // A director crash before this save cannot leave dispatched work.
    batch.workers = workers.map((w) => w.pid).filter(Boolean)
    season.save()
    for (const send of begin) send()
    await Promise.all(exits)
  } finally {
    for (const w of workers) if (w.connected) w.disconnect()
    await Promise.all(exits)
  }
  assert(
    !stopped && !failed,
    "Batch incomplete. Inspect recovery before resuming.",
  )
  delete batch.workers
  season.verifyBatch()
}

if (import.meta.main) {
  let season
  process.on("message", ({ index, permit }) => {
    // Load the worker list only after the director has saved ownership.
    if (!season) {
      season = new Season(process.argv[2])
      assert.equal(season.s.stage, "frozen")
      season.checkBatch()
    }
    assert.equal(read(season.dir + "/operator.lock"), process.ppid)
    assert(season.s.batch.workers.includes(process.pid))
    const row = season.s.batch.jobs[index]
    if (permit !== undefined)
      assert(
        season.s.interventions.some(
          (e) =>
            e.batch === season.s.batch.id &&
            e.reason === "technical-retry" &&
            e.attempts?.some((a) => a.key === row.key && a.attempt === permit),
        ),
        "Missing retry authorization",
      )
    try {
      season.run(row, undefined, undefined, permit)
      process.send("verified")
    } catch (error) {
      process.send(
        error.code === "DISPATCH" && infrastructureReady()
          ? "technical"
          : "stop",
      )
    }
  })
}
