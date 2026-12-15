// One bounded research invocation. No guest source is imported as a module.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import {
  admitPractice,
  executePractice,
  verifyPractice,
} from "../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import { read, write, sourcePath, load } from "./session.mjs"
import { rawPath, rawBytes, verify } from "./evidence.mjs"
import { rivals, stageLimit, repeatKeys } from "./design.mjs"

const [dir, stage, key] = process.argv.slice(2)
const limit = stageLimit(stage)
const state =
  stage === "counter"
    ? (await import("./counter.mjs")).loadCounter(dir)
    : stage === "calibration"
      ? (await import("./calibration.mjs")).loadCalibration(dir)
      : load(dir)
const repeat = key.startsWith("repeat-")
const id = repeat ? key.slice(7) : key
assert(
  !state.stop &&
    state.attempts[key]?.status === "reserved" &&
    state.running === key,
)
assert(!repeat || repeatKeys(state).includes(id))
const row = read(dir + "/" + stage + ".json").rows.find((r) => r.key === id)
const { match } = row
function entrant(seat, id) {
  const source = state.roster?.[seat]
    ? readFileSync(dir + "/private/" + seat + ".ts", "utf8")
    : ((stage === "calibration" || stage === "counter"
        ? undefined
        : rivals(state.paired)[seat]) ??
      readFileSync(sourcePath(dir, seat, stage), "utf8"))
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok && id.endsWith(checked.sourceHash))
  const entry = state.entries[stage][seat] ?? state.roster?.[seat]
  if (entry) assert.equal(checked.metadata.sourceArtifact.hash, entry.artifact)
  return { ...checked, id, source }
}
const request = admitPractice({
  contractVersion: "local-workshop-v1",
  requestId: id,
  match,
  strategies: {
    bottom: entrant(row.bottom, match.bottomStrategyRevisionId),
    top: entrant(row.top, match.topStrategyRevisionId),
  },
})
assert.equal(
  request.match.initialInitiativePlayerId,
  row.slot.initialInitiativePlayerId,
)
const admitted = verifyPractice(request)
assert(Date.now() - state.started + state.elapsed < limit)
const { chronicle } = executePractice(admitted)
const bytes = Buffer.from(JSON.stringify(chronicle))
write(rawPath(dir, key), gzipSync(bytes))
const { record } = verify(row, bytes)
if (repeat) assert(bytes.equals(rawBytes(dir, id)), "Repeat mismatch")
console.log(JSON.stringify(record))
