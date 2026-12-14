import assert from "node:assert/strict"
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

process.umask(0o077)
const [name, command, ...args] = process.argv.slice(2)
assert(
  name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name),
  "Session name required",
)
const dir = ".strategy-lab/exhibition/" + name
if (command === "prepare") {
  prepare(dir, args[0] ?? "files")
  write(dir + "/attribution.json", template)
  console.log(dir + "/brief")
} else {
  const { run } = await import("./run.mjs")
  const { feedback, report } = await import("./report.mjs")
  locked(dir, () => {
    const state = load(dir, command !== "report")
    if (command === "import") console.log(submit(dir, state, ...args).status)
    else if (command === "fixtures") {
      for (const seat of seats)
        console.log(seat, submit(dir, state, args[0], seat).status)
    } else if (command === "freeze") freeze(dir, state, "revision")
    else if (command === "practice") {
      freeze(dir, state, "initial")
      run(dir, state, "initial")
    } else if (command === "feedback") feedback(dir, state)
    else if (command === "play") run(dir, state, "revision")
    else if (command === "report") report(dir, state)
    else
      throw Error(
        "Expected prepare, import, fixtures, practice, feedback, freeze, play or report",
      )
    if (state.stop) {
      console.error(state.stop)
      process.exitCode = 1
    }
  })
}
