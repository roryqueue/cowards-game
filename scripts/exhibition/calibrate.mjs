import assert from "node:assert/strict"
import { locked } from "./session.mjs"
import { run } from "./run.mjs"
import { loadCalibration, prepareCalibration } from "./calibration.mjs"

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
  assert(command === "play")
  locked(dir, () => {
    const state = loadCalibration(dir)
    run(dir, state, "calibration")
    if (state.stop) {
      console.error(state.stop)
      process.exitCode = 1
    }
  })
}
