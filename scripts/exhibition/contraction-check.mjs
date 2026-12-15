// Reconstruct one completed two-pair archive without rewriting its report.
import assert from "node:assert/strict"
import { load } from "./session.mjs"
import { results, repeats } from "./results.mjs"
import { rivalIds, opponentNames } from "./design.mjs"
import {
  inspectContractions,
  leaders,
  practiceSplit,
  sample,
} from "./contraction.mjs"

const name = process.argv[2]
assert(name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
const dir = ".strategy-lab/exhibition/" + name
const state = load(dir, false)
assert(state.paired && !state.stop && !state.running && state.revision)
assert.deepEqual(repeats(dir, state), ["identical", "identical"])
const [initial, revised, final] = ["initial", "revision", "final"].map(
  (stage) => {
    const rows = results(dir, state, stage, inspectContractions)
    assert.equal(rows.length, stage === "final" ? 8 : 16)
    assert(
      rows.every((r) => r.status === "ok"),
      "Expected all scored recordings to be valid",
    )
    return rows.map(sample)
  },
)
function compare(group) {
  const opposite = group.filter((m) => {
    const cut = m.cuts.find((c) => c.phase === 2)
    if (!cut) return false
    const {
      center: [a, b],
      after: [x, y],
    } = cut
    return (a - b) * (x - y) < 0
  })
  return {
    center: leaders(group, "center"),
    allActive: leaders(group, "after"),
    opposite: leaders(opposite, "center"),
  }
}
const practice = [...initial, ...revised]
const byOpponent = {}
for (const id of rivalIds(state.roster)) {
  const [full, openOrShared] = practiceSplit(practice, id)
  byOpponent[opponentNames[id]] = {
    ...compare(practice.filter((m) => m.opponent === id)),
    full,
    openOrShared,
  }
}
console.log(
  JSON.stringify(
    { name, practice: compare(practice), byOpponent, finals: compare(final) },
    null,
    2,
  ),
)
