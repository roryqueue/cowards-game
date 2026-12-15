import { isDeepStrictEqual } from "node:util"
import { defenders } from "./defense.mjs"
import { condition, points, score } from "./results.mjs"
import { inspectContractions } from "./contraction.mjs"

const central = (s) =>
  s?.position && [5, 6].includes(s.position.x) && [5, 6].includes(s.position.y)
const defender = "player:duel:a"
const contest = "player:duel:b"

// Count defenders at the resolution boundary. A later STONE fall is not a death.
export function exchanges(replay) {
  const hits = []
  const internal = []
  let counter = null
  const {
    states,
    projection: { events },
  } = replay
  for (const e of events) {
    const n = e.sequence
    const find = (id, index = n - 1) =>
      states[index].board.soldiers.find((s) => s.id === id)
    const add = (kind) =>
      hits.push({ kind, event: n, phase: e.context.phaseNumber })
    if (e.type === "PUSH_RESOLVED") {
      const p = find(e.payload.soldierId),
        v = find(e.payload.targetSoldierId)
      if (!central(v) || v.status !== "ACTIVE") continue
      if (central(find(v.id, n))) {
        if (p.ownerPlayerId === contest && v.ownerPlayerId === defender)
          internal.push({
            kind: "Within center",
            event: n,
            phase: e.context.phaseNumber,
          })
        continue
      }
      if (p.ownerPlayerId === contest && v.ownerPlayerId === defender)
        add("Push")
      if (
        p.ownerPlayerId === defender &&
        v.ownerPlayerId === contest &&
        counter === null
      ) {
        const advance = events[n + (e.payload.pushedOffBoard ? 2 : 1)]
        if (
          advance?.type !== "MOVE_ADVANCED" ||
          advance.payload.soldierId !== p.id
        )
          throw Error("Missing Advance after Push")
        counter = advance.sequence
      }
    } else if (e.type === "BACKSTAB_RESOLVED") {
      for (const id of new Set(e.payload.pairs.map((p) => p.victimId))) {
        const v = find(id)
        if (
          v.ownerPlayerId === defender &&
          central(v) &&
          v.status === "ACTIVE" &&
          find(id, n)?.status === "STONE"
        )
          add("Backstab")
      }
    }
  }
  return { hits, counter, internal }
}

export function inspectDefense(replay, view) {
  const { cuts } = inspectContractions(replay, view)
  return { cuts, ...exchanges(replay) }
}

export const pushes = (r) => r.trace.hits.filter((h) => h.kind === "Push")
export function sameOpening(original, brace) {
  if (
    original.status !== "ok" ||
    brace.status !== "ok" ||
    original.trace.counter !== brace.trace.counter
  )
    return false
  const end = original.trace.counter
  const opening = (r) =>
    end === null ? r.view.frames : r.view.frames.filter((f) => f[0] <= end)
  return isDeepStrictEqual(opening(original), opening(brace))
}
export function firstDifference(original, variant) {
  const left = original.view.frames,
    right = variant.view.frames
  const i = left.findIndex((f, k) => !isDeepStrictEqual(f, right[k]))
  if (i < 0 && left.length === right.length) return null
  if (!left[i] || !right[i] || left[i][0] !== right[i][0])
    throw Error("Unmatched first change")
  return i
}

export function defenseComparison(rows, checks, stopped = false) {
  let aligned = 0
  const sets = defenders.map((pair, index) =>
    pair.map((a, i) => {
      const starts = rows
        .filter((r) => r.a === a && r.b === "contest")
        .sort((x, y) => x.slot.ordinal - y.slot.ordinal)
      let tally = score(starts)
      for (const [k, r] of starts.entries()) {
        const control = rows.find(
          (c) =>
            c.a === defenders[0][i] &&
            c.b === "contest" &&
            c.slot.ordinal === k,
        )
        if (
          !control ||
          r.stage !== "counter" ||
          r.arena !== "smoke" ||
          r.arm !== "E" ||
          condition(r) !== condition(control) ||
          !isDeepStrictEqual(r.slot, control.slot) ||
          !isDeepStrictEqual(r.arenaVariant, control.arenaVariant)
        ) {
          tally = null
          continue
        }
        if (index === 1) {
          if (sameOpening(control, r)) aligned++
          else tally = null
        }
      }
      return { a, starts, tally }
    }),
  )
  const complete =
    !stopped &&
    rows.length === 24 &&
    sets.flat().every((g) => g.tally) &&
    aligned === 8 &&
    checks.length === 2 &&
    checks.every((c) => c === "identical")
  const changes = complete
    ? sets.slice(1).map((pair) =>
        pair.map((g, i) => {
          const base = sets[0][i],
            counts = [0, 0, 0]
          let prevented = 0,
            added = 0
          for (const [j, r] of g.starts.entries()) {
            const before = base.starts[j]
            counts[Math.sign(points[r.result] - points[before.result]) + 1]++
            const repeated = pushes(before).length >= 2,
              now = pushes(r).length >= 2
            if (repeated && !now) prevented++
            if (!repeated && now) added++
          }
          const delta = g.tally.points - base.tally.points
          return {
            better: counts[2],
            same: counts[1],
            worse: counts[0],
            delta,
            prevented,
            added,
            improved: prevented > added && delta > 0,
          }
        }),
      )
    : null
  return { sets, complete, aligned, changes }
}
