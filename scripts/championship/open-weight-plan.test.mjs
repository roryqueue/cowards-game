import assert from "node:assert/strict"
import { test } from "node:test"
import { forecast, policy, routes, screen } from "./open-weight-plan.mjs"

test("edition reserves both trials, double opening, actual Cup seats and technical costs", () => {
  const plan = forecast()
  assert.deepEqual(plan.windows, {
    trials: 40,
    identity: 8,
    opening: 16,
    revisions: 88,
    semifinals: 4,
    final: 2,
    midFinal: 2,
    technicalReserve: 8,
  })
  assert.equal(plan.units, 168)
  assert.equal(plan.inferenceCents, 5040)
  assert.equal(plan.totalCents, 8540)
  assert(plan.totalCents < 10000)
})

test("desk screen separates average cost from maximum holds and never qualifies a model", () => {
  const rows = routes.map(screen)
  assert.equal(new Set(rows.map((r) => r.model)).size, rows.length)
  const families = rows
    .filter((r) => r.fitsSample)
    .map((r) => r.model.split("/")[0])
  assert.equal(new Set(families).size, 18)
  assert(
    rows.every((r) => r.fullHoldCalls >= 0 && r.fullHoldCalls <= policy.calls),
  )
  const get = (model) => rows.find((r) => r.model === model)
  assert.equal(get("amazon/ergo-1.0").sampleUsd, "0.16985")
  assert.equal(get("amazon/ergo-1.0").fullHoldCalls, 32)
  assert.equal(get("z-ai/glm-5.4").fitsSample, true)
  assert.equal(get("z-ai/glm-5.4").fullHoldCalls, 22)
  assert.equal(get("moonshotai/kimi-k3.1-pro").fullHoldCalls, 23)
  assert.equal(get("qwen/qwen3.8-2.4t-a95b").fitsSample, false)
  assert.equal(screen(["test", "route", 10000, 10000]).fullHoldCalls, 0)
  assert.throws(() => screen(["test", "route", -1, 2]))
})
