// Private worker. Never load a Strategy module here.
import { isDeepStrictEqual } from "node:util"
import process from "node:process"
import {
  fields,
  matchBytes,
  readJob,
  source,
  sources,
} from "../../../apps/runtime-service/practice/job-input.mjs"
import { execute, validate } from "../runner.mjs"
import { bind, hash } from "../format.mjs"

function accepts(job) {
  if (job?.kind === "compile")
    return fields(job, ["kind", "source"]) && source(job.source)
  if (
    job?.kind !== "practice" ||
    !fields(job, ["kind", "dir", "row", "board", "sources"]) ||
    typeof job.dir !== "string" ||
    !job.dir ||
    !sources(job.sources)
  )
    return false
  const { season, bottomRevision, topRevision } = job.row
  const condition = { ...job.row }
  for (const field of [
    "key",
    "matchId",
    "season",
    "rules",
    "bottomRevision",
    "topRevision",
  ])
    delete condition[field]
  const expected = bind(season, condition, {
    [condition.bottom]: bottomRevision,
    [condition.top]: topRevision,
  })
  return (
    isDeepStrictEqual(expected, job.row) &&
    condition.stage === "practice" &&
    condition.arena === job.board.id &&
    condition.geometry === job.board.geometry &&
    bottomRevision.sourceHash === hash(job.sources.bottom) &&
    topRevision.sourceHash === hash(job.sources.top)
  )
}

const job = await readJob(process.stdin, matchBytes, accepts)
const answer =
  job.kind === "compile"
    ? validate(job.source)
    : execute(job.dir, job.row, job.board, job.sources)
process.stdout.write(JSON.stringify(answer))
