// Private worker. Never load a Strategy module here.
import { readFileSync } from "node:fs"
import process from "node:process"
import { execute, validate } from "../runner.mjs"
const job = JSON.parse(readFileSync(0, "utf8"))
const answer =
  job.kind === "compile"
    ? validate(job.source)
    : execute(job.dir, job.row, job.board, job.sources)
process.stdout.write(JSON.stringify(answer))
