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
  expect(await openDraft(key, encrypted)).toEqual(draft)
  await expect(
    openDraft(globalThis.btoa("b".repeat(32)), encrypted),
  ).rejects.toThrow()
})
