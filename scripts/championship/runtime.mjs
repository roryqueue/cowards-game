import { registerHooks } from "node:module"
import { job } from "./job.mjs"
import assert from "node:assert/strict"
import process from "node:process"

// An isolated process sees just this board in addition to the official ones.
registerHooks({
  resolve(name, context, next) {
    if (name === "@cowards/spec")
      return {
        shortCircuit: true,
        url: new URL("./private-spec.mjs", import.meta.url).href,
      }
    return next(name, context)
  },
})
const { admitPractice, verifyPractice, executePractice } =
  await import("../../apps/runtime-service/src/local.ts")
const { checkPracticeProvider } =
  await import("../../apps/runtime-service/src/local-provider.ts")
const { requestId, match, sources } = job
function revision(side) {
  const checked = checkPracticeProvider("typescript", sources[side])
  assert(checked.ok)
  return { ...checked.revision, id: match[side + "StrategyRevisionId"] }
}
const admitted = admitPractice({
  contractVersion: "local-workshop-v1",
  requestId,
  match,
  strategies: { bottom: revision("bottom"), top: revision("top") },
})
process.stdout.write(JSON.stringify(executePractice(verifyPractice(admitted))))
