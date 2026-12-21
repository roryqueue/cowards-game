import assert from "node:assert/strict"
import { points, standings } from "../format.mjs"

const soldier = (id) =>
  id.replace("bottom-soldier-", "Blue ").replace("top-soldier-", "Orange ")
export const regular = (g) => g.stage === "league"
export const openFixture = (g) => regular(g) || g.stage === "exhibition"
const pair = (g) => [g.bottom, g.top].sort().join("/")
const active = (pieces) => pieces.filter((v) => v >= 0 && v % 5 !== 4).length

// Use the actual board changes, including simultaneous Backstabs. Confirmation
// events don't count as further losses. A tie doesn't reset the last leader.
export function inspect({ packed, events }, winner, cue) {
  assert.equal(events.at(-1).type, "MATCH_ENDED")
  const changes = [],
    reversals = [],
    pushers = new Map(),
    falls = [[], []],
    pushCounts = [0, 0]
  let lastLead = 0,
    lastCounts,
    hook,
    pushes = 0,
    contractions = 0
  for (const [sequence, , , , , , pieces] of [
    ...packed.frames,
    ...packed.extra,
  ].sort((a, b) => a[0] - b[0])) {
    if (!pieces) continue
    const blue = active(pieces.slice(0, 8)),
      orange = active(pieces.slice(8))
    if (lastCounts === blue * 10 + orange) continue
    lastCounts = blue * 10 + orange
    const lead = Math.sign(blue - orange)
    if (lead && lastLead && lead !== lastLead) reversals.push(sequence)
    if (lead) lastLead = lead
    changes.push({ sequence, blue, orange })
  }
  assert.deepEqual(changes[0], { sequence: 0, blue: 8, orange: 8 })
  let previous
  for (const { sequence, type, payload: p } of events) {
    if (type === "CONTRACTION_RESOLVED") contractions++
    if (type === "SOLDIER_FELL" && p.reason !== "NO_ADVANCE")
      falls[p.soldierId.startsWith("bottom-") ? 0 : 1].push(sequence)
    if (
      type !== "PUSH_RESOLVED" ||
      p.targetSoldierId.split("-")[0] === p.soldierId.split("-")[0]
    )
      continue
    pushes++
    pushCounts[p.soldierId.startsWith("bottom-") ? 0 : 1]++
    const name = soldier(p.soldierId)
    if (!pushers.has(name)) pushers.set(name, [])
    pushers.get(name).push(sequence)
    const target = soldier(p.targetSoldierId)
    // An immediate reply is more useful to follow than an isolated Push.
    if (
      previous &&
      previous.target === name &&
      previous.name === target &&
      sequence - previous.sequence < 60 &&
      !hook.reply
    ) {
      hook = {
        sequence: previous.sequence,
        text: `Watch ${target} and ${name} trade Pushes`,
        reply: sequence,
      }
    }
    hook ??= { sequence, text: `Watch ${name} push ${target}` }
    previous = { name, target, sequence }
  }
  if (cue !== undefined) {
    const event = events.find((e) => e.sequence === cue)
    assert(
      event && ["PUSH_RESOLVED", "MOVE_ADVANCED"].includes(event.type),
      "Select a recorded Push or Advance",
    )
    const p = event.payload
    hook = {
      sequence: cue,
      text:
        event.type === "PUSH_RESOLVED"
          ? `Watch ${soldier(p.soldierId)} push ${soldier(p.targetSoldierId)}`
          : `Follow ${soldier(p.soldierId)}’s ${p.advanceCredit === false ? "return" : "Advance"}`,
    }
  }
  if (!hook) {
    const move = events.find(
      (e) => e.type === "MOVE_ADVANCED" && e.payload.advanceCredit !== false,
    )
    hook = move
      ? {
          sequence: move.sequence,
          text: `Follow ${soldier(move.payload.soldierId)}’s first Advance`,
        }
      : { sequence: 0, text: "Compare the two starting lines" }
  }
  const [name, sequences] =
    [...pushers].sort((a, b) => b[1].length - a[1].length)[0] ?? []
  const star = sequences?.length >= 3 ? { name, sequences } : null
  const final = changes.at(-1)
  const close = Math.max(final.blue, final.orange) <= 1
  const sign = winner === packed.bottom ? 1 : winner === packed.top ? -1 : 0
  const deficit = changes.reduce((best, c) =>
    sign * (c.orange - c.blue) > sign * (best.orange - best.blue) ? c : best,
  )
  const comeback = sign * (deficit.orange - deficit.blue)
  return {
    pushCounts,
    falls,
    hook,
    changes,
    reversals,
    close,
    comeback,
    deficit,
    collapse: comeback >= 3,
    star,
    pushes,
    contractions,
    events: events.length,
  }
}

// Expectations are fixed before the whole matchday. No partial same-day
// results, roster order or retrospective season ratings.
export function rank(games, teams, cutoff, pins = []) {
  const league = games.filter(regular)
  const table = standings(teams, league)
  const stakes = (rows) =>
    rows
      .map((r) => [r.team, r.place === 1, r.place <= cutoff])
      .sort()
      .join("|")
  const original = stakes(table)
  const prior = new Map(),
    impacts = new Map()
  for (const [ix, g] of league.entries()) {
    if (!prior.has(g.day))
      prior.set(
        g.day,
        new Map(
          standings(
            teams,
            league.filter((r) => r.day < g.day),
          ).map((r) => [r.team, r]),
        ),
      )
    const before = prior.get(g.day)
    const rate = (t) => {
      const r = before.get(t)
      return r.points / (r.wins + r.draws + r.losses || 1)
    }
    const loser = g.winner === g.bottom ? g.top : g.bottom
    g.expectation = g.day > 1 ? [rate(g.bottom), rate(g.top)] : null
    g.upset = !!(
      g.expectation &&
      g.winner &&
      rate(loser) - rate(g.winner) >= 0.75
    )
    // Change only this result and recompute all three standings criteria.
    // League points and head-to-head depend only on pairing and outcome.
    const key = pair(g) + "/" + (g.winner ?? "")
    if (!impacts.has(key))
      impacts.set(
        key,
        [g.bottom, g.top].some((winner) => {
          if (winner === g.winner) return false
          const alternative = league.with(ix, { ...g, winner })
          return stakes(standings(teams, alternative)) !== original
        }),
      )
    g.consequential = impacts.get(key)
  }
  for (const g of games) {
    const h = g.highlights
    g.rating =
      3 * Math.min(3, h.reversals.length) +
      2 * Math.min(3, h.comeback) +
      3 * Number(h.close) +
      2 * Number(!!h.star) +
      Math.min(3, h.pushes / 3) +
      (g.upset ? 3 : 0) +
      (g.consequential ? 2 : 0) +
      (h.collapse ? 1 : 0)
  }
  const order = games.toSorted((a, b) => b.rating - a.rating)
  const byId = new Map(order.map((g) => [g.key, g]))
  assert(
    new Set(pins).size === pins.length &&
      pins.length <= 5 &&
      pins.every((key) => byId.has(key) && openFixture(byId.get(key))),
    "Pin up to five different open fixtures",
  )
  const priority = [
    ...pins.map((k) => byId.get(k)),
    ...order.filter(openFixture),
  ]
  const distinct = (rows, key) => {
    const seen = new Set()
    return rows.filter((g) => {
      const id = key(g)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
  }
  const picks = [
    ...new Set([
      ...pins.map((k) => byId.get(k)),
      ...distinct(priority, (g) => g.arena + "/" + pair(g)),
    ]),
  ].slice(0, 5)
  const rounds = [...new Set(league.map((g) => g.day))]
    .sort((a, b) => a - b)
    .map((day) => priority.find((g) => regular(g) && g.day === day))
  const rivals = Object.values(Object.groupBy(league, pair))
    .filter((group) => new Set(group.map((g) => g.day)).size > 1)
    .map((group) => {
      const [a, b] = pair(group[0]).split("/")
      const total = (t) => group.reduce((n, g) => n + points(g.winner, t), 0)
      const examples = distinct(
        priority.filter((g) => group.includes(g)),
        (g) => g.day,
      )
        .slice(0, 2)
        .sort((a, b) => a.day - b.day)
      return {
        gap: Math.abs(total(a) - total(b)),
        examples: examples.map((g) => g.key),
      }
    })
    .sort((a, b) => a.gap - b.gap)
    .slice(0, 3)
  const chosen = new Set(picks)
  const ordinary = games
    .filter((g) => openFixture(g) && !chosen.has(g))
    .filter(
      (_, i, a) =>
        Math.floor((i * 5) / a.length) !== Math.floor(((i - 1) * 5) / a.length),
    )
    .slice(0, 5)
  const keys = (rows) => rows.map((g) => g.key)
  return {
    table,
    picks: keys(picks),
    rounds: keys(rounds),
    rivals,
    ordinary: keys(ordinary),
    ranking: keys(order),
  }
}
