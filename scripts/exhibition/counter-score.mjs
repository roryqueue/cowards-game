import { hash } from "./design.mjs"
import { groups } from "./counter.mjs"
import { inspectContractions } from "./contraction.mjs"
import { condition, score, points } from "./results.mjs"

// The same fixed player B is the challenger even when colors switch.
export const outcome = (r) => ({ W: "L", D: "D", L: "W" })[r.result]
const center = (s) =>
  s?.position && [5, 6].includes(s.position.x) && [5, 6].includes(s.position.y)
export function interventions(replay) {
  const hits = []
  for (const e of replay.projection.events) {
    const push = e.type === "PUSH_RESOLVED"
    if (!push && e.type !== "BACKSTAB_RESOLVED") continue
    const n = e.sequence
    const find = (index, id) =>
      replay.states[index].board.soldiers.find((s) => s.id === id)
    const pairs = push
      ? [
          {
            attackerId: e.payload.soldierId,
            victimId: e.payload.targetSoldierId,
          },
        ]
      : e.payload.pairs
    for (const { attackerId, victimId } of pairs) {
      const attacker = find(n - 1, attackerId)
      const victim = find(n - 1, victimId)
      if (
        attacker?.ownerPlayerId !== "player:duel:b" ||
        victim?.ownerPlayerId !== "player:duel:a" ||
        victim.status !== "ACTIVE" ||
        !center(victim)
      )
        continue
      if (push ? center(find(n, victimId)) : center(attacker)) continue
      hits.push({
        event: n,
        kind: push ? "Push" : "Backstab",
        phase: e.context.phaseNumber,
      })
    }
  }
  return hits
}

export function inspectCounter(replay, view) {
  const trace = inspectContractions(replay, view)
  const second = trace.cuts.find((c) => c.phase === 2)
  let through = second?.event
  if (second)
    while (replay.projection.events[through + 1]?.type === "SOLDIER_FELL")
      through++
  return {
    ...trace,
    hits: interventions(replay),
    opening: second ? hash(view.frames.filter((f) => f[0] <= through)) : null,
  }
}

export function comparison(rows, checks, stopped = false) {
  let aligned = 0
  const controls = rows.filter((r) => groups[0].includes(r.b))
  const sets = groups.map((ids, index) =>
    ids.map((id, i) => {
      const a = "a" + (i + 1)
      const starts = rows
        .filter((r) => r.a === a && r.b === id)
        .sort((x, y) => x.slot.ordinal - y.slot.ordinal)
      let tally = score(starts, true)
      for (const [k, r] of starts.entries()) {
        const control = controls.find(
          (c) => c.a === a && c.b === groups[0][i] && c.slot.ordinal === k,
        )
        if (
          !control ||
          r.stage !== "counter" ||
          r.arena !== "smoke" ||
          r.arm !== "E" ||
          condition(r) !== condition(control) ||
          hash(r.slot) !== hash(control.slot) ||
          hash(r.arenaVariant) !== hash(control.arenaVariant)
        ) {
          tally = null
          continue
        }
        if (index === 3) {
          if (
            control.status === "ok" &&
            r.status === "ok" &&
            control.trace.opening &&
            control.trace.opening === r.trace.opening
          )
            aligned++
          else tally = null
        }
      }
      return { a, id, starts, tally }
    }),
  )
  const complete =
    !stopped &&
    rows.length === 32 &&
    sets.flat().every((g) => g.tally) &&
    aligned === 8 &&
    checks.length === 2 &&
    checks.every((c) => c === "identical")
  const changes = (from, to) =>
    sets[from].map((g, i) => {
      const other = sets[to][i]
      if (!g.tally || !other.tally) return null
      const counts = [0, 0, 0]
      for (const [j, r] of g.starts.entries()) {
        const change = points[outcome(other.starts[j])] - points[outcome(r)]
        counts[Math.sign(change) + 1]++
      }
      return {
        better: counts[2],
        same: counts[1],
        worse: counts[0],
        delta: other.tally.points - g.tally.points,
      }
    })
  return {
    sets,
    aligned,
    complete,
    contest: changes(1, 2),
    late: changes(0, 3),
  }
}
