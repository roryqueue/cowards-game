import { it, expect } from "vitest"
import { firstRecording } from "../../learn/recording.js"
import type { SoloRun } from "../types.js"
import { applyCommand, ownedBook } from "./team.js"
import { evidence, matched } from "./evidence.js"

const data = firstRecording(undefined, "trained")
if (data.status !== "ready") throw Error()
const [revision, opponentRevisionId] =
  data.projection.reproducibility.strategyRevisionIds
const run: SoloRun = {
  revisionId: revision!,
  arena: "Smoke",
  summary: {
    status: "complete",
    matchSetId: "test",
    matchCount: 1,
    scoring: { complete: true, degraded: false, rankings: [] },
    opponentRevisionId: opponentRevisionId!,
    matches: [
      {
        matchId: data.metadata.matchId,
        bottomPlayerId: data.metadata.bottomPlayerId,
        topPlayerId: data.metadata.topPlayerId,
        status: "complete",
        hasReplay: true,
      },
    ],
  },
}
const record = evidence(data, run)!
const other = revision!.slice(0, -4) + "abcd"
const ids = new Set([revision!, other])
const profile = {
  action: "profile",
  name: "North",
  philosophy: "Guard the rim",
  revision,
}
const book = applyCommand(null, profile, ids, null)!
const pin = {
  action: "pin",
  instruction: "Hold the rear",
  measure: "Blue caught from behind",
  sequence: 500,
  fact: "invented",
}
it("uses only verified public facts for a coaching moment", () => {
  expect(record.actions.length).toBeGreaterThan(10)
  expect(JSON.stringify(record)).not.toMatch(
    /objective|cells|memory|source|awareness/i,
  )
  expect(evidence({ ...data, mode: "owner" }, run)).toBeNull()
  expect(
    evidence(data, {
      ...run,
      summary: { ...run.summary, opponentRevisionId: "other" },
    }),
  ).toBeNull()
  expect(applyCommand(book, { ...pin, sequence: -1 }, ids, record)).toBeNull()
  expect(applyCommand(book, pin, ids, record)?.note?.moment.fact).toContain(
    "Orange 6",
  )
  for (const key of ["arena", "side", "seed", "opponent", "opponentRevision"]) {
    expect(
      matched(record.opening, {
        ...record.opening,
        revision: other,
        [key]: "other",
      }),
    ).toBe(false)
  }
})
it("reserves field changes for the owner’s decision and keeps a reversible history", () => {
  expect(applyCommand(null, profile, new Set(), null)).toBeNull()
  const saved = applyCommand(book, pin, ids, record)!
  const candidate = applyCommand(
    saved,
    { action: "candidate", revision: other },
    ids,
    null,
  )!
  expect(candidate.current).toBe(revision)
  expect(ownedBook(candidate, new Set([revision!]))).toBe(false)
  const decide = {
    action: "decide",
    reason: "Found a gap",
    choice: "Field candidate",
  }
  for (const choice of ["Keep current", "Revise again"]) {
    expect(
      applyCommand(candidate, { ...decide, choice }, ids, null)?.current,
    ).toBe(revision)
  }
  const field = applyCommand(candidate, decide, ids, null)!
  expect(field.current).toBe(other)
  const restored = applyCommand(
    field,
    { ...decide, choice: "Restore", revision },
    ids,
    null,
  )!
  expect(restored.current).toBe(revision)
  expect(restored.history[1]?.note?.moment.sequence).toBe(500)
})
