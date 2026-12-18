// Local rehearsal only. A worker can run only its assigned frozen condition.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { pool } from "../../league/pool.mjs"
import { freezeInput } from "../atlas/pool.mjs"
import { fixture, slug } from "../format.mjs"
import { build, read } from "../runner.mjs"
import { prepare, Season } from "../season.mjs"

const [name, atlas, worker] = process.argv.slice(2)
assert(slug(name) && slug(atlas))
const root = resolve(".strategy-lab/championship")
const dir = root + "/" + name
const scripts = {
  comet: [pool.reckless, pool.haven],
  ember: [pool.cautious],
  tide: [pool.pincer],
}
const teams = Object.keys(scripts).map((id) => ({ id, model: "fixture-" + id }))
const width = 3
process.umask(0o077)
mkdirSync(root, { recursive: true })
if (!existsSync(dir)) {
  const folder = resolve(".strategy-lab/atlas", atlas)
  prepare(
    dir,
    freezeInput(folder, read(folder + "/pool.json"), {
      ...fixture(3, 2),
      teams,
    }),
  )
}
const season = new Season(dir)
assert(season.config.rehearsal)
assert.deepEqual(season.config.roster, teams)
const lock = dir + "/operator.lock"
if (worker !== undefined) {
  assert.equal(read(lock), process.ppid)
  assert.equal(season.s.stage, "frozen")
  season.checkBatch()
  for (let i = Number(worker); i < season.s.batch.jobs.length; i += width) {
    season.run(season.s.batch.jobs[i])
    console.log(season.s.batch.id, i + 1, "verified")
  }
} else {
  writeFileSync(lock, String(process.pid), { flag: "wx" })
  try {
    build(dir)
    while (true) {
      if (season.s.stage === "ready" || season.s.stage === "released") {
        if (season.day === 2) {
          if (
            !season.latest().decision.next ||
            season.latest().decision.exhausted
          )
            break
          season.tiebreak()
        } else {
          season.open()
          for (const team of season.teams) {
            const call = (action, args) =>
              season.author(team, season.day, action, args)
            call("start")
            const source = scripts[team][season.day - 1]
            if (source) call("submit", { source })
            else call("retain")
            if (team === "comet" && season.day === 2)
              call("notes", {
                statement:
                  "Scripted change. Chasing contact risks the rim. Try Haven to preserve the formation. Expect fewer falls, at the risk of conceding space. Low confidence.",
                notebook: "PRIVATE-DEMO-NOTE",
              })
            call("finish")
          }
          season.freeze()
        }
      }
      assert.equal(season.s.stage, "frozen")
      const codes = await Promise.all(
        Array.from({ length: width }, (_, i) =>
          once(
            spawn(
              process.execPath,
              ["--import", "tsx", import.meta.filename, name, atlas, String(i)],
              { stdio: "inherit" },
            ),
            "exit",
          ),
        ),
      )
      assert(
        codes.every(([code]) => code === 0),
        "Check failed jobs before retrying",
      )
      season.play()
      console.log(season.release().table)
    }
  } finally {
    unlinkSync(lock)
  }
}
