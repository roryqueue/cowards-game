import process from "node:process"
import {
  fields,
  matchBytes,
  readJob,
  sources,
} from "../../apps/runtime-service/practice/job-input.mjs"

// Load before registering the private catalog hook. Do not import the
// public catalog here, even indirectly.
export const job = await readJob(
  process.stdin,
  matchBytes,
  (value) =>
    fields(value, ["requestId", "match", "sources"]) &&
    typeof value.requestId === "string" &&
    /^[a-f0-9]{64}$/.test(value.requestId) &&
    sources(value.sources) &&
    fields(value.match, [
      "matchId",
      "seed",
      "bottomPlayerId",
      "topPlayerId",
      "arenaVariant",
      "bottomStrategyRevisionId",
      "topStrategyRevisionId",
    ]) &&
    Object.entries(value.match).every(([key, v]) =>
      key === "arenaVariant"
        ? typeof v?.id === "string"
        : typeof v === "string" && v.length > 0,
    ),
)
