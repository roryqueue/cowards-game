import { readFileSync } from "node:fs"
import { analyze } from "./analysis.js"
const rows = readFileSync(0, "utf8")
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line))
console.log(JSON.stringify(analyze(rows, process.argv[2]), null, 2))
