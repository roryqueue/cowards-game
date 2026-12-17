import { it, expect } from "vitest"
import { seal, openDraft } from "./private-draft.js"
it("keeps source and metadata opaque and refuses a switched account", async () => {
  const key = globalThis.btoa("a".repeat(32))
  const draft = {
    source: "private-code",
    sourceFormat: "python" as const,
    label: "private-label",
    notes: "private-notes",
  }
  const encrypted = await seal(key, draft)
  expect(encrypted).not.toContain("private")
  expect(await openDraft(key, encrypted)).toEqual({
    ...draft,
    callbacks: "classic",
    coordinateMode: "global-v1",
    orderContract: "json-v1",
    visibility: "clear-v1",
  })
  await expect(
    openDraft(globalThis.btoa("b".repeat(32)), encrypted),
  ).rejects.toThrow()
})

it("recovers each setting independently across draft generations", async () => {
  const key = globalThis.btoa("b".repeat(32))
  const draft = {
    source: "old code",
    sourceFormat: "rust" as const,
    label: "mine",
    notes: "",
  }
  for (const settings of [
    { coordinateMode: "relative-v1" },
    { orderContract: "structured-v1" },
    { visibility: "stone-cover-v1" },
    { orderContract: "json-v1", visibility: "full-cover-v1" },
    { orderContract: "structured-v1", visibility: "stone-cover-v1" },
  ] as const) {
    const sealed = await seal(key, { ...draft, ...settings })
    expect(await openDraft(key, sealed)).toEqual({
      ...draft,
      callbacks: "classic",
      coordinateMode: "global-v1",
      orderContract: "json-v1",
      visibility: "clear-v1",
      ...settings,
    })
  }
})
