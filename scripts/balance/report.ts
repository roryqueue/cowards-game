import { readFileSync } from "node:fs"
import { analyze, analyzeChallenge, analyzeRecovery } from "./analysis.js"
const rows = readFileSync(0, "utf8")
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line))
const study = process.argv[2]
const report =
  study === "recovery"
    ? analyzeRecovery(rows)
    : study === "challenge"
      ? analyzeChallenge(rows)
      : analyze(rows, study)
console.log(JSON.stringify(report, null, 2))
