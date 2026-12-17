import { expect, it } from "vitest"
import { PERSONAL_OPPONENT } from "@cowards/spec/local-settings"
import { soloPracticeCondition } from "@cowards/spec"
import { candidates } from "./candidates.js"

const prefix =
  "strategy-revision:workshop:typescript:author-v1:relative-v1:structured-v1:stone-cover-v1:"
const id = prefix + "a".repeat(64)
const twin = prefix + "b".repeat(64)
const row = {
  id,
  label: "Reusable",
  selected: true,
  sourceHash: "same",
  matchId: "practice-1",
  side: "top" as const,
  seed: soloPracticeCondition("top", "second").seed,
  arenaId: "arena:smoke:v1",
  opponent: PERSONAL_OPPONENT,
  opponentRevisionId: twin,
}

it("counts only the author seat, including a mirror, regardless of duplicate labels and hashes", () => {
  const book = candidates(
    [
      row,
      { ...row, matchId: "practice-2", opponentRevisionId: id },
      { ...row, id: twin, selected: false, matchId: null },
    ],
    [],
  )
  expect(book.selected).toBe(id)
  expect(book.candidates[0]).toMatchObject({
    tested: true,
    missingEvidence: false,
    starts: [
      {
        opponent: twin,
        available: true,
        initialInitiative: "second",
        startingSide: "top",
        opponentCoordinates: "relative-v1",
      },
      { opponent: id, available: true },
    ],
  })
  expect(book.candidates[1]).toMatchObject({
    tested: false,
    starts: [],
    missingEvidence: false,
  })
})
it("keeps historical starts but does not offer stale or unverifiable repeats", () => {
  const preset = {
    ...row,
    opponent: "player:opponent:cautious",
    opponentRevisionId:
      "strategy-revision:structured-v1:stone-cover-v1:" + "c".repeat(64),
  }
  const book = candidates(
    [
      preset,
      { ...row, seed: "unverified" },
      { ...row, arenaId: "missing" },
      { ...row, opponentRevisionId: "unknown" },
    ],
    [
      {
        id: "opponent:cautious",
        label: "Cautious",
        revisionId: "strategy-revision:" + "d".repeat(64),
      },
    ],
  )
  expect(book.candidates[0]).toMatchObject({
    tested: true,
    missingEvidence: true,
    starts: [
      {
        available: false,
        opponent: "cautious",
        opponentRevisionId: preset.opponentRevisionId,
      },
    ],
  })
})
