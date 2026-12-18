import assert from "node:assert/strict"
import { matrix } from "../format.mjs"
import { allocation, verifyOpening } from "./commit.mjs"

// Trusted adapter for the Cup director. The caller supplies the
// locked ties and looks up verified conditions from private evidence.
// No per-tie author reads. Return one batch only after every check passes.
export function cupBatch(atlas, stage, ties, evidence) {
  const { cutoff, roster } = atlas.commitment.settings
  const match =
    /^(quarter|semi|final-a|final-b|final)(?:-reserve\/([12]))?$/.exec(stage)
  assert(match)
  const [, round, reserve] = match
  assert(
    reserve ? ["quarter", "semi", "final"].includes(round) : round !== "final",
  )
  assert(cutoff === 8 || cutoff === 4)
  const count = round === "quarter" ? 4 : round === "semi" ? 2 : 1
  assert(
    count * 2 <= cutoff &&
      ties.length > 0 &&
      (reserve ? ties.length <= count : ties.length === count),
  )
  assert(
    ties.every((pair) => pair.length === 2) &&
      new Set(ties.flat()).size === ties.length * 2,
  )
  assert(ties.flat().every((id) => roster.some((t) => t.id === id)))
  assert.deepEqual(
    atlas.openings.map((o) => o.slot),
    allocation(
      atlas.commitment.settings.days,
      atlas.commitment.settings.edition,
    ),
  )
  const boards = atlas.openings.filter((o) =>
    reserve ? o.slot === stage : o.slot.startsWith(stage + "/"),
  )
  assert.equal(
    boards.length,
    reserve ? 1 : { quarter: 3, semi: 5, "final-a": 3, "final-b": 4 }[round],
  )
  for (const [i, o] of boards.entries()) {
    verifyOpening(atlas.root, atlas.commitment, o)
    for (const pair of ties)
      for (const row of matrix(pair, o.board, stage, i + 1))
        assert.deepEqual(evidence(row), row, "Incomplete parallel ties")
  }
  return boards
}
