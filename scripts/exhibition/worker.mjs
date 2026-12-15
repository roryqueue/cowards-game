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
import { rivals, limit, protocol, pairsBrief } from "./design.mjs"

const [dir, stage, key] = process.argv.slice(2)
const state =
  stage === "calibration"
    ? (await import("./calibration.mjs")).loadCalibration(dir)
    : load(dir)
const repeat = key.startsWith("repeat-")
const id = repeat ? key.slice(7) : key
assert(
  !state.stop &&
    state.attempts[key]?.status === "reserved" &&
    state.running === key,
)
assert(
  !repeat ||
    (stage === "calibration"
      ? state.repeats
      : protocol(state.paired ? pairsBrief : undefined).repeats
    ).includes(id),
)
const row = read(dir + "/" + stage + ".json").rows.find((r) => r.key === id)
const { match } = row
function entrant(seat, id) {
  const source =
    (stage === "calibration" ? undefined : rivals(state.paired)[seat]) ??
    readFileSync(sourcePath(dir, seat, stage), "utf8")
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok && id.endsWith(checked.sourceHash))
  if (state.entries[stage][seat])
    assert.equal(
      checked.metadata.sourceArtifact.hash,
      state.entries[stage][seat].artifact,
    )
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
