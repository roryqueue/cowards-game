import { expect, it } from "vitest"
import {
  localRevisionModifiers,
  matchOrders,
} from "@cowards/spec/local-settings"
import {
  classic,
  localExample,
  newStrategy,
  settingsForRevision,
} from "./local-draft.js"
import { workshopEntry } from "./entry.js"

it("starts every language with a matching editable Scout and honors explicit choices", () => {
  expect(newStrategy).toEqual({
    callbacks: "author-v1",
    coordinateMode: "relative-v1",
    orderContract: "structured-v1",
    visibility: "stone-cover-v1",
  })
  for (const language of ["typescript", "python", "rust", "zig"] as const) {
    const template = {
      sourceFormat: language,
      source: "legacy",
      label: "original",
      structuredSource: "orders",
    }
    const scout = localExample(template, newStrategy)
    expect(scout.sourceFormat).toBe(language)
    expect(scout.source).toBe("orders")
    expect(() =>
      localExample({ ...template, structuredSource: "" }, newStrategy),
    ).toThrow("Missing Workshop example")
    expect(
      localExample(template, { ...newStrategy, visibility: "clear-v1" }).source,
    ).toBe(scout.source)
    expect(localExample(template, classic).source).toBe(template.source)
    expect(
      localExample(template, { ...classic, visibility: "full-cover-v1" })
        .source,
    ).toBe(template.source)
  }
  expect(workshopEntry("1")).toBe("1")
  expect(workshopEntry("classic")).toBe("classic")
  expect(workshopEntry("new")).toBe("new")
  expect(workshopEntry("other")).toBe("")
})

it("keeps modifier-free IDs historical and rejects mismatched seats in either direction", () => {
  expect(localRevisionModifiers()).toBe("")
  const ids = [
    "",
    "stone-cover-v1:",
    "full-cover-v1:",
    "structured-v1:",
    "structured-v1:stone-cover-v1:",
    "structured-v1:full-cover-v1:",
  ]
  for (const a of ids) {
    const bottom = "revision:" + a + "a"
    const settings = settingsForRevision(bottom)
    if (!a) expect(settings).toEqual(classic)
    expect(
      localRevisionModifiers(settings.orderContract, settings.visibility),
    ).toBe(a)
    for (const b of ids) {
      const run = () => matchOrders(bottom, "revision:" + b + "b")
      if (a === b) expect(run()).toBe(settings.orderContract)
      else expect(run).toThrow()
    }
  }
})
