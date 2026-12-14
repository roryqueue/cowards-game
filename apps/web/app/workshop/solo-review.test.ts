import { expect, it } from "vitest"
import { practiceOpponents } from "@cowards/spec"
import { firstRecording } from "../learn/recording.js"
import { summarizeSolo, samePosition, firstDifference } from "./solo-review.js"
import { challenges, changedLines, suggestions } from "./practice-tools.js"

const sample = firstRecording()
if (sample.status !== "ready") throw Error("recording missing")
it("rejects public inspection, never synthesizes private cells and matches conditions", () => {
  expect(summarizeSolo(sample, sample)).toBeNull()
  const before = summarizeSolo(sample, {
    ...sample,
    mode: "owner",
    ownerPlayerId: sample.metadata.bottomPlayerId,
  })!
  expect(before.firstBackstab).toEqual({ sequence: 159, victim: "Blue" })
  expect(before.actions.length).toBeGreaterThan(1)
  expect(
    before.actions.every(
      (a) => a.cells === null && a.soldier.startsWith("bottom-"),
    ),
  ).toBe(true)
  const after = {
    ...before,
    revision: "another",
    actions: before.actions.slice(0, -1),
  }
  const clone = {
    ...after,
    revision: "revision:structured-v1:one",
    opponentRevision: before.opponentRevision.replace(
      "strategy-revision:",
      "strategy-revision:structured-v1:",
    ),
  }
  expect(samePosition(before, clone)).toBe(true)
  const cover = {
    ...clone,
    revision: "revision:structured-v1:full-cover-v1:one",
    opponentRevision: clone.opponentRevision.replace(
      ":structured-v1:",
      ":structured-v1:full-cover-v1:",
    ),
  }
  expect(samePosition(before, cover)).toBe(true)
  expect(samePosition(before, { ...cover, revision: clone.revision })).toBe(
    false,
  )
  expect(
    samePosition(before, {
      ...clone,
      opponentRevision: "strategy-revision:structured-v1:" + "f".repeat(64),
    }),
  ).toBe(false)
  expect(firstDifference(before, after)).toBe(after.actions.length)
  for (const key of ["side", "arena", "opponent", "opponentRevision", "seed"]) {
    expect(samePosition(before, { ...after, [key]: "changed" })).toBe(false)
  }
})
it("covers each opponent, handles inserted lines and completes language-specific API access", () => {
  expect(challenges.map(([slug]) => slug)).toEqual([
    ...practiceOpponents.map((o) => o.slug),
    "",
  ])
  expect(changedLines("a\nb", "a\nc\nb")).toEqual({
    start: 1,
    removed: [],
    added: ["c"],
  })
  expect(suggestions("typescript")[0]?.expression).toBe("input.mySoldiers")
  expect(suggestions("python")[0]?.expression).toBe('input["mySoldiers"]')
  for (const language of ["rust", "zig"])
    expect(suggestions(language)[0]?.expression).toBe('"mySoldiers"')
})
