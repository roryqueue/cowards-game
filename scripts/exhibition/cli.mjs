import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import {
  prepare,
  locked,
  load,
  submit,
  freeze,
  template,
  write,
} from "./session.mjs"
import { seats } from "./design.mjs"
import { run } from "./run.mjs"
import { feedback, report } from "./report.mjs"

process.umask(0o077)
const [name, command, ...args] = process.argv.slice(2)
assert(
  name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name),
  "Session name required",
)
const dir = ".strategy-lab/exhibition/" + name
const rehearsal = command === "rehearse"
if (command === "prepare" || (rehearsal && !existsSync(dir))) {
  prepare(dir, rehearsal ? "fixtures" : (args[0] ?? "files"))
  write(dir + "/attribution.json", template)
  console.log(dir + "/brief")
}
if (command !== "prepare")
  locked(dir, () => {
    const state = load(dir, command !== "report")
    const fixtures = (stage) => {
      for (const seat of seats) {
        console.log(seat, submit(dir, state, stage, seat).status)
        if (state.stop) break
      }
    }
    const practice = () => {
      freeze(dir, state, "initial")
      run(dir, state, "initial")
    }
    switch (command) {
      case "import":
        console.log(submit(dir, state, ...args).status)
        break
      case "fixtures":
        fixtures(args[0])
        break
      case "practice":
        practice()
        break
      case "feedback":
        feedback(dir, state)
        break
      case "freeze":
        freeze(dir, state, "revision")
        break
      case "play":
        run(dir, state, "revision")
        break
      case "rehearse":
        if (!state.stop && !state.feedback) {
          fixtures("initial")
          if (!state.stop) practice()
          if (!state.stop) feedback(dir, state)
        }
        if (!state.stop) fixtures("revision")
        if (!state.stop) {
          freeze(dir, state, "revision")
          run(dir, state, "revision")
        }
        report(dir, state)
        break
      case "report":
        report(dir, state)
        break
      default:
        throw Error(
          "Expected prepare, import, fixtures, practice, feedback, freeze, play, report or rehearse",
        )
    }
    if (state.stop) {
      console.error(state.stop)
      process.exitCode = 1
    }
  })
