import assert from "node:assert/strict"
import { locked } from "./session.mjs"
import { run } from "./run.mjs"
import { loadCalibration, prepareCalibration } from "./calibration.mjs"
import { calibrationReport } from "./calibration-report.mjs"

process.umask(0o077)
const [name, command] = process.argv.slice(2)
assert(
  name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name),
  "Session name required",
)
const root = ".strategy-lab/exhibition/",
  dir = root + name
if (command === "prepare") {
  prepareCalibration(dir, root + "duel25", root + "pairs26")
  console.log(dir + "/calibration.json")
} else {
  assert(["play", "report"].includes(command), "Use prepare, play or report")
  locked(dir, () => {
    const state = loadCalibration(dir, command === "play")
    if (command === "play") run(dir, state, "calibration")
    else if (!calibrationReport(dir, state).complete) process.exitCode = 1
    if (state.stop) {
      console.error(state.stop)
      process.exitCode = 1
    }
  })
}
