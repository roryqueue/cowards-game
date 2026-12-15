import assert from "node:assert/strict"
import { prepareCounter, prepareDefense, loadCounter } from "./counter.mjs"
import { locked } from "./session.mjs"
import { run } from "./run.mjs"
process.umask(0o077)
const [name, command] = process.argv.slice(2)
assert(name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
const root = ".strategy-lab/exhibition/",
  dir = root + name
if (command === "prepare" || command === "prepare-defense") {
  if (command === "prepare-defense") prepareDefense(dir, root + "center27")
  else prepareCounter(dir, root + "ready27")
  console.log(dir + "/counter.json")
} else {
  assert(["play", "report"].includes(command), "Use prepare, play or report")
  const report =
    command === "report" ? (await import("./counter-report.mjs")).report : null
  locked(dir, () => {
    const state = loadCounter(dir, !report)
    if (report) {
      if (!report(dir, state)) process.exitCode = 1
    } else run(dir, state, "counter")
    if (state.stop) {
      console.error(state.stop)
      process.exitCode = 1
    }
  })
}
