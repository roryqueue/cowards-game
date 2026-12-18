import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import process from "node:process"
import { read } from "./runner.mjs"
import { Season } from "./season.mjs"

// Workers never write director state. One owner per frozen condition, even
// when a sibling fails. Wait for every child before dropping the CLI lock.
export async function parallel(season, width) {
  assert(Number.isSafeInteger(width) && width >= 1 && width <= 4)
  if (width === 1 || season.s.stage === "verified") return season.play()
  assert.equal(season.s.stage, "frozen")
  season.checkBatch()
  const workers = Array.from({ length: width }, (_, i) =>
    once(
      spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          import.meta.filename,
          season.dir,
          String(i),
          String(width),
        ],
        { stdio: ["ignore", "ignore", "inherit"] },
      ),
      "exit",
    ),
  )
  const results = await Promise.allSettled(workers)
  assert(
    results.every((r) => r.status === "fulfilled" && r.value[0] === 0),
    "Inspect failed jobs and retry play",
  )
  season.play()
}
if (import.meta.main) {
  const [dir, start, width] = process.argv.slice(2)
  assert.equal(read(dir + "/operator.lock"), process.ppid)
  const s = new Season(dir)
  assert.equal(s.s.stage, "frozen")
  s.checkBatch()
  for (let i = Number(start); i < s.s.batch.jobs.length; i += Number(width))
    s.run(s.s.batch.jobs[i])
}
