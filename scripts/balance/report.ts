import { readFileSync } from "node:fs"
import {
  analyze,
  analyzeChallenge,
  analyzeCounter,
  analyzeCross,
  analyzeIsolation,
  analyzeRecovery,
} from "./analysis.js"
import { analyzeField } from "./dominance.js"
const rows = readFileSync(0, "utf8")
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line))
const study = process.argv[2]
function report() {
  switch (study) {
    case "cross":
      return analyzeCross(rows)
    case "field":
    case "extended":
      return analyzeField(rows, study)
    case "isolation":
      return analyzeIsolation(rows)
    case "counter":
    case "switch":
    case "side":
      return analyzeCounter(rows, study)
    case "recovery":
      return analyzeRecovery(rows)
    case "challenge":
      return analyzeChallenge(rows)
    default:
      return analyze(rows, study)
  }
}
console.log(JSON.stringify(report(), null, 2))
