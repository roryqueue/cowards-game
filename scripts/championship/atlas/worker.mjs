import process from "node:process"
import { existsSync } from "node:fs"
import { read, write } from "../runner.mjs"
import { trial } from "./calibrate.mjs"
const [dir, index, width] = process.argv.slice(2)
import { rules } from "../format.mjs"
import assert from "node:assert/strict"
assert.deepEqual(read(dir + "/rules.json"), rules)
const jobs = read(dir + "/jobs.json")
for (let i = Number(index); i < jobs.length; i += Number(width)) {
  const { board, ordinal } = jobs[i]
  const file = dir + "/trial-" + i + ".json"
  if (!existsSync(file))
    write(file, {
      geometry: board.geometry,
      ordinal,
      result: trial(board, ordinal),
    })
}
