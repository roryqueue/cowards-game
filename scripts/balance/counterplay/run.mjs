// The local practice service compiles, admits, isolates and reconstructs each Match.
import assert from "node:assert/strict"
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  admitPractice,
  executePractice,
  verifyPractice,
} from "../../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../../apps/runtime-service/src/local-provider.ts"
import { identity } from "./schedule.mjs"
import { dir, schedule, modes, roster, counter, fallback } from "./study.mjs"

const write = (file, data) =>
  writeFileSync(file, data, { flag: "wx", mode: 0o600 })
mkdirSync(dir, { recursive: true, mode: 0o700 })
const repeat = process.argv[2] === "--repeat"
const selected = repeat || process.argv[2] === "--only"
const keys = selected ? process.argv.slice(3) : []
const [lane = 0, lanes = 1, limit = 288] = selected
  ? []
  : process.argv.slice(2).map(Number)
assert(
  Number.isInteger(lane) &&
    lane >= 0 &&
    Number.isInteger(lanes) &&
    lane < lanes &&
    Number.isInteger(limit) &&
    limit > 0 &&
    limit <= 288,
)
const rows = schedule().filter((row) => !selected || keys.includes(row.key))
if (selected)
  assert(
    keys.length > 0 && rows.length === keys.length,
    "Expected distinct study keys",
  )
const startFile = dir + "/start"
if (!existsSync(startFile)) {
  try {
    write(startFile, String(Date.now()))
  } catch (e) {
    if (e.code !== "EEXIST") throw e
  }
}
const cutoff =
  Number(readFileSync(startFile, "utf8")) +
  (counter || fallback ? 1800000 : 7200000)
const revisions = {},
  hashes = {},
  cache = new Map()
for (const orders of ["json-v1", "structured-v1"]) {
  revisions[orders] = {}
  hashes[orders] = {}
  for (const [name, source] of Object.entries(roster(orders))) {
    if (!cache.has(source)) {
      const checked = validatePracticeSource({
        source,
        sourceFormat: "typescript",
        includePrivateArtifact: true,
      })
      assert(checked.ok, JSON.stringify(checked.validation?.errors))
      cache.set(source, { ...checked, source })
    }
    revisions[orders][name] = cache.get(source)
    hashes[orders][name] = cache.get(source).sourceHash
  }
}
const lock = dir + "/roster.json"
if (!existsSync(lock)) write(lock, JSON.stringify(hashes))
assert.deepEqual(hashes, JSON.parse(readFileSync(lock)))
for (const [i, row] of rows.entries()) {
  if (
    i >= limit ||
    Math.floor(i / Object.keys(modes).length) % lanes !== Number(lane)
  )
    continue
  const file = dir + "/" + row.key
  if (!repeat && existsSync(file + ".json")) continue
  const now = Date.now()
  if (!repeat && now + 60000 > cutoff) break
  const match = identity(row, hashes)
  const rev = revisions[modes[row.arm].orders]
  const strategies = {
    bottom: { ...rev[row.bottom], id: match.bottomStrategyRevisionId },
    top: { ...rev[row.top], id: match.topStrategyRevisionId },
  }
  const request = admitPractice({
    contractVersion: "local-workshop-v1",
    requestId: row.key,
    match,
    strategies,
  })
  assert.equal(
    request.match.initialInitiativePlayerId,
    row.slot.initialInitiativePlayerId,
  )
  if (repeat) {
    const saved = gunzipSync(readFileSync(file + ".gz"))
    const { chronicle } = executePractice(verifyPractice(request))
    assert(
      saved.equals(Buffer.from(JSON.stringify(chronicle))),
      "Chronicle changed: " + row.key,
    )
    console.log("Byte-identical Chronicle", row.key)
    continue
  }
  write(file + ".json", JSON.stringify(match))
  try {
    const { chronicle, finalState } = executePractice(verifyPractice(request))
    write(file + ".gz", gzipSync(JSON.stringify(chronicle)))
    const violations = chronicle.events.filter(
      (e) => e.type === "RUNTIME_VIOLATION",
    ).length
    console.log(
      i,
      row.key,
      Date.now() - now,
      finalState.outcome.type,
      violations,
    )
  } catch (e) {
    write(file + ".error", String(e))
    console.error(i, row.key, Date.now() - now, String(e))
  }
}
