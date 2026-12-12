// Offline only. Each process runs one deterministic slice of the fixed schedule.
// stdout contains summary JSON lines only. No private recordings are saved.
import assert from "node:assert/strict"
import { schedule } from "./design.js"
import { execute } from "./execute.js"

const [index = "0", count = "1"] = process.argv.slice(2)
const lane = Number(index)
const lanes = Number(count)
assert(Number.isInteger(lanes) && lanes > 0 && lanes <= schedule.length)
assert(Number.isInteger(lane) && lane >= 0 && lane < lanes)
for (let i = lane; i < schedule.length; i += lanes) {
  const trial = schedule[i]!
  try {
    console.log(JSON.stringify(execute(trial)))
  } catch (error) {
    console.error(
      trial.id,
      error instanceof Error ? error.message : "Execution failed",
    )
    console.log(JSON.stringify({ id: trial.id, missing: true }))
    process.exitCode = 1
  }
}
