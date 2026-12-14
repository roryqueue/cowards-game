import { expect, it } from "vitest"
import {
  localOrderContracts,
  revisionOrders,
  revisionVisibility,
} from "@cowards/spec"
import {
  listPracticeTemplates,
  soloOpponentRevision,
  WORKSHOP_OPPONENTS,
} from "./workshop.js"
import { createDevelopmentSeedData } from "./seed.js"
import { trainedStrategy } from "./soldier-training.js"

it("isolates the fixed series and serves exact editable solo opponents under all six settings", () => {
  const templates = listPracticeTemplates()
  const seeds = createDevelopmentSeedData().revisions
  const ids = new Set()
  for (const opponent of WORKSHOP_OPPONENTS) {
    const slug = opponent.id === "opponent:cautious" ? "cautious" : "reckless"
    const original = seeds.find((s) => s.strategyId === opponent.strategyId)!
    expect(opponent.revisionId).toBe(original.id)
    const example = templates.find((t) => t.id === "template:" + slug)!
    expect(example.source).toBe(trainedStrategy(slug))
    expect(example.source).not.toBe(original.source)
    expect(example.validation.valid).toBe(true)
    for (const orders of localOrderContracts) {
      for (const visibility of [
        "clear-v1",
        "stone-cover-v1",
        "full-cover-v1",
      ] as const) {
        const revision = soloOpponentRevision(opponent.id, orders, visibility)
        expect(revision.source).toBe(example.source)
        expect(revision.id).not.toBe(original.id)
        expect(revisionOrders(revision.id)).toBe(orders)
        expect(revisionVisibility(revision.id)).toBe(visibility)
        ids.add(revision.id)
      }
    }
  }
  expect(ids.size).toBe(12)
})
