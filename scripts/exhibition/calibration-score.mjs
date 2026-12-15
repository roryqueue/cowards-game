import { probes, opponents, rule } from "./calibration.mjs"
import { condition, score } from "./results.mjs"

// Align by the development entry's side and initiative, independent of file order.
export function evaluate(rows, checks, stopped = false) {
  const byOpponent = opponents.map((id) => {
    const starts = probes.map((a) =>
      rows
        .filter((row) => row.a === a && row.b === id)
        .sort((a, b) => a.slot.ordinal - b.slot.ordinal),
    )
    const scores = starts.map((group) => score(group))
    const points = scores.every(Boolean)
      ? scores[0].points + scores[1].points
      : null
    return { id, starts: starts.flat(), scores, points }
  })
  function compare(ids) {
    const [left, right] = ids.map((id) =>
      byOpponent.find((entry) => entry.id === id),
    )
    if (left.points === null || right.points === null)
      return { ids, eligible: false, reasons: ["Incomplete"] }
    const different = []
    for (const row of left.starts) {
      const match = right.starts.find(
        (r) => r.a === row.a && condition(r) === condition(row),
      )
      if (row.result !== match.result) different.push([row, match])
    }
    const points = probes.map(
      (_, i) => left.scores[i].points + right.scores[i].points,
    )
    const reasons = []
    if (points.some((n) => n < rule.minimum || n > rule.maximum))
      reasons.push("Entry outside 2–6")
    if (
      [left, right].some(
        (x) => x.points < rule.opponentMin || x.points > rule.opponentMax,
      )
    )
      reasons.push("Opponent outside 1–7")
    if (different.length < rule.disagreements)
      reasons.push("Fewer than two changes")
    return {
      ids,
      points,
      different,
      deviation: points.reduce((sum, x) => sum + Math.abs(x - 4), 0),
      reasons,
      eligible: !reasons.length,
    }
  }
  const reference = compare(["cautious", "pincer"])
  const pairs = rule.pairs.map(compare)
  const complete =
    !stopped &&
    rows.length === 48 &&
    byOpponent.every((r) => r.points !== null) &&
    checks.length === 2 &&
    checks.every((c) => c === "identical")
  const eligible = pairs.filter((p) => p.eligible)
  // Stable sort preserves the frozen order on exact ties.
  eligible.sort(
    (a, b) =>
      b.different.length - a.different.length || a.deviation - b.deviation,
  )
  return {
    byOpponent,
    reference,
    pairs,
    complete,
    selected: complete ? (eligible[0] ?? null) : null,
  }
}
