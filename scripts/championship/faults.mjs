import console from "node:console"
// Never touch a season. Exercise dispatch failure, a legal opening followed
// by an invalid output, interrupted verification and lost evidence in a scratch directory.
import { gzipSync, gunzipSync } from "node:zlib"
import assert from "node:assert/strict"
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  unlinkSync,
  readFileSync,
} from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import {
  bind,
  configuration,
  fixture,
  matrix,
  revision,
  hash,
} from "./format.mjs"
import {
  checkRecording,
  build,
  execute,
  read,
  validate,
  write,
  publicReplay,
} from "./runner.mjs"
const dir = mkdtempSync(join(tmpdir(), "championship-fault-"))
try {
  mkdirSync(dir + "/matches")
  const board = configuration(fixture(2, 2)).regular[0]
  const source =
    'export default {selectActivations(){return {activationOrders:[],strategyMemory:null}},soldierBrain(input){return {action:{type:input.roundNumber===1?"TURN_TO_STONE":"INVALID"},soldierMemory:"private-marker"}}}'
  const rival = source.replace('"INVALID"', '"TURN_TO_STONE"')
  assert(validate(source) && validate(rival))
  const row = bind("fault", matrix(["a", "b"], board, "practice", 1)[0], {
    a: revision("fault", "a", hash(source)),
    b: revision("fault", "b", hash(rival)),
  })
  const run = () => execute(dir, row, board, { bottom: source, top: rival })
  const stem = dir + "/matches/" + row.key
  const log = () => read(stem + ".json")
  assert.throws(run, /Technical dispatch/)
  assert.equal(log().result, undefined)
  assert.equal(log().attempts[0].status, "technical")
  build(dir)
  const result = run()
  assert(result.violations > 0)
  assert.doesNotMatch(JSON.stringify(publicReplay(dir, row)), /private-marker/)
  const recording = readFileSync(stem + ".gz")
  // Recreate the crash boundary after durable Go completion. Even with no
  // executable, recovery must reconcile the same recording and stop there.
  unlinkSync(dir + "/runner")
  checkRecording(dir, row, board)
  const wire = gunzipSync(readFileSync(stem + ".public.gz"))
  write(stem + ".public.gz", gzipSync(wire.toString() + "\n"))
  assert.throws(() => checkRecording(dir, row, board), /Conflicting replay/)
  unlinkSync(stem + ".public.gz")
  write(stem + ".json", {
    row,
    attempts: [
      log().attempts[0],
      { started: log().attempts[1].started, status: "running" },
    ],
  })
  assert.deepEqual(run(), result)
  assert.deepEqual(run(), result)
  assert.deepEqual(readFileSync(stem + ".gz"), recording)
  assert.equal(log().attempts.length, 2)
  unlinkSync(stem + ".gz")
  assert.throws(run)
  assert.equal(log().attempts.length, 2)
  console.log(
    "Recovered one verified Match with",
    result.violations,
    "Strategy violations after one technical failure. No duplicate dispatch.",
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
