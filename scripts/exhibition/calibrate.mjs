import assert from "node:assert/strict"
import { locked, prepare, write, template } from "./session.mjs"
import { run } from "./run.mjs"
import { loadCalibration, prepareCalibration } from "./calibration.mjs"
import { readFileSync } from "node:fs"
import { results, repeats } from "./results.mjs"
import { evaluate } from "./calibration-score.mjs"
import { rivalIds } from "./design.mjs"
import { calibrationReport } from "./calibration-report.mjs"

process.umask(0o077)
const [name, command, target] = process.argv.slice(2)
assert(
  name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name),
  "Session name required",
)
const root = ".strategy-lab/exhibition/",
  dir = root + name
if (command === "prepare") {
  prepareCalibration(dir, root + "duel25", root + "pairs26")
  console.log(dir + "/calibration.json")
} else if (command === "stage") {
  assert(
    target && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(target),
    "Fresh target name required",
  )
  locked(dir, () => {
    const state = loadCalibration(dir)
    const study = evaluate(
      results(dir, state, "calibration"),
      repeats(dir, state),
      !!state.stop || !!state.running,
    )
    assert(study.selected, "No qualifying roster")
    const roster = { manifest: state.calibration },
      sources = {}
    for (const [i, id] of study.selected.ids.entries()) {
      const slot = rivalIds(true)[i]
      roster[slot] = { id, ...state.entries.calibration[id] }
      sources[slot] = readFileSync(
        dir + "/private/" + id + "/calibration.ts",
        "utf8",
      )
    }
    prepare(root + target, "pairs", { roster, sources })
    write(root + target + "/attribution.json", template)
    console.log(root + target + "/brief")
  })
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
