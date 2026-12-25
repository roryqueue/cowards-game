// Offline economic screen only. No credentials, dispatch, roster admission or Atlas access.
import assert from "node:assert/strict"
import console from "node:console"
import { charge, limits, policy, forecast } from "./authors/window-budget.mjs"
export { policy, forecast }

// OpenRouter /api/v1/models/{id}/endpoints, 2026-12-19. Model, provider tag,
// uncached input and total output in nanodollars per token (no promotions).
// Research options can exceed the number of paid attempts. See the v3.6 plan.
export const routes = [
  ["deepseek/deepseek-v4.1-flash-1214", "pearl-research/fp4", 50, 300],
  ["mistralai/mistral-5-flash", "mistral/zdr", 210, 600],
  ["amazon/ergo-1.0", "doubleword/mxfp4", 780, 2340],
  ["minimax/minimax-m3.1-flash", "doubleword/nvfp4", 110, 480],
  ["moonshotai/kimi-k3.1-pro", "wafer/us", 207, 8100],
  ["z-ai/glm-5.4", "primeintellect", 1200, 4000],
  ["qwen/qwen3.8-2.4t-a95b", "alibaba", 2000, 6000],
  ["qwen/qwen4-35b-a3b", "pearl-research/fp8", 40, 300],
  ["openai/gpt-oss-120b", "coreweave/fp4", 30, 170],
  ["google/gemma-4-31b-it", "coreweave/fp4", 100, 340],
  ["nvidia/nemotron-3.5-super-vl", "crusoe/bf16", 100, 400],
  ["tencent/hy4", "deepinfra/fp8", 834, 2501],
  ["thinkingmachines/inkling-2-small", "cloudflare", 150, 500],
  ["xiaomi/mimo-v2.6-pro", "xiaomi/fp8", 435, 870],
  ["reflection/beam-1.0-501b-a23b", "reflection", 125, 400],
  ["stepfun/step-5", "stepfun/fp8", 1000, 2700],
  ["inclusionai/ling-3.2-flash", "deepinfra/fp4", 300, 900],
  ["ibm-granite/granite-4.2-8b", "coreweave/bf16", 60, 150],
  ["baidu/ernie-5.5-flash-preview", "baidu", 280, 1130],
  ["z-ai/glm-5.3-flash", "cohere/nvfp4", 74, 240],
  ["stepfun/step-3.7-flash", "stepfun/fp8", 200, 1150],
  ["moonshotai/kimi-k2.7-code", "coreweave/int4", 600, 3000],
]

// The sample includes reasoning in output. Allocate the 5.5% credit fee once.
// Conservatively round each request up to the next nanodollar.
export function screen([model, route, input, output]) {
  assert([input, output].every((n) => Number.isSafeInteger(n) && n > 0))
  const rate = { inputNano: input, outputNano: output, fixedNano: 0 }
  const price = (i, o) => charge(rate, i, o)
  const sample = price(5000, 1200)
  const fullHold = price(limits.input, limits.output)
  const cap = policy.windowCents * 10_000_000
  const sampleCalls = 24
  // Each previous response settles at sample usage before reserving the next.
  const fullHoldCalls =
    fullHold > cap
      ? 0
      : Math.min(policy.calls, 1 + Math.floor((cap - fullHold) / sample))
  return {
    model,
    route,
    sampleUsd: ((sample * sampleCalls) / 1e9).toFixed(5),
    fitsSample: sample * sampleCalls <= cap,
    fullHoldCalls,
  }
}

if (import.meta.main) {
  console.log("Planning only | 2026-12-19 | No inference or admission")
  console.log(forecast())
  console.table(routes.map(screen))
}
