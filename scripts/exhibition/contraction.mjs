// Exploratory, offline only. Team order here is always Blue, Orange.
// Read the public boards at every event, including intermediate Pushes.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { studySprites } from "../balance/arenas/sprites.mjs"

const middle = (s) =>
  s.position && [5, 6].includes(s.position.x) && [5, 6].includes(s.position.y)
const side = (s) => (s.id.startsWith("bottom-") ? 0 : 1)
const active = (s) => s.status === "ACTIVE"
const count = (soldiers) => {
  const tally = [0, 0]
  for (const s of soldiers) if (active(s)) tally[side(s)]++
  return tally
}

export function inspectContractions(replay, view) {
  assert.equal(replay.mode, "public")
  const {
    states,
    projection: { events },
  } = replay
  const cuts = [],
    marks = new Set([0, view.frames.length - 1])
  const starts = [0, 0],
    centralStarts = [0, 0],
    first = [null, null]
  const at = new Map(view.frames.map(([n], i) => [n, i]))
  let previous = ""
  for (const e of events) {
    const n = e.sequence
    const soldiers = states[n].board.soldiers
    if (e.type === "ACTIVATION_STARTED") {
      const s = soldiers.find((s) => s.id === e.payload.soldierId)
      starts[side(s)]++
      if (middle(s)) centralStarts[side(s)]++
    }
    const occupants = soldiers.filter(middle)
    for (const s of occupants) if (active(s)) first[side(s)] ??= n
    const signature = occupants
      .map((s) => [s.id, s.status, s.position.x, s.position.y].join("/"))
      .join(",")
    // BACKSTAB_RESOLVED updates the board before the viewer shows
    // SOLDIER_STONED. Link to the first visible frame of the new position.
    if (signature !== previous && at.has(n)) {
      marks.add(at.get(n))
      previous = signature
    }
    if (e.type !== "CONTRACTION_RESOLVED") continue
    const index = at.get(n)
    assert(index > 0)
    marks.add(index - 1)
    marks.add(index)
    const before = count(states[n - 1].board.soldiers),
      after = count(soldiers)
    // The board changes once. The following SOLDIER_FELL events can
    // include STONE that was already counted as a loss in an earlier Phase.
    cuts.push({
      phase: e.context.phaseNumber,
      event: n,
      before,
      after,
      center: count(occupants),
      vacant: 4 - occupants.length,
      lost: before.map((v, i) => v - after[i]),
    })
  }
  return {
    cuts,
    starts,
    centralStarts,
    first,
    frames: [...marks]
      .sort((a, b) => a - b)
      .map((i) => {
        const [n, text, phase, , , inset, pieces] = view.frames[i]
        const soldiers = states[n].board.soldiers
        return {
          n,
          text,
          phase: phase ?? 1,
          inset,
          pieces,
          active: count(soldiers),
          center: count(soldiers.filter(middle)),
        }
      }),
  }
}

export function sample(row) {
  const { view, trace } = row
  const blue = row.bottom === row.a
  const lost = (i) => trace.cuts.reduce((total, c) => total + c.lost[i], 0)
  assert.equal(lost(blue ? 0 : 1), row.practice.losses.contraction)
  if (row.rival) assert.equal(lost(blue ? 1 : 0), row.rival.losses.contraction)
  return {
    key: view.key,
    stonePoses: view.stonePoses,
    stage: row.stage,
    opponent: row.b,
    names: [view.bottom, view.top],
    firstSide: view.first,
    blue,
    winner: row.result === "D" ? null : (row.result === "W") === blue ? 0 : 1,
    ...trace,
  }
}

// Split only the starts with an actual center leader. A STONE blocks a
// square for either team and gives neither team an ACTIVE Soldier.
export function practiceSplit(matches, opponent) {
  const full = [],
    sharedOrOpen = []
  for (const m of matches) {
    if (m.stage === "final" || m.opponent !== opponent) continue
    const cut = m.cuts.find((c) => c.phase === 2)
    if (!cut || cut.center[0] === cut.center[1]) continue
    if (!cut.vacant && cut.center.includes(0)) full.push(m)
    else sharedOrOpen.push(m)
  }
  return [leaders(full, "center"), leaders(sharedOrOpen, "center")]
}

// Compare the Phase 2 leader against the eventual result, including draws.
// An early finish or tied count supplies no leader.
export function leaders(matches, field) {
  const result = { ahead: 0, draw: 0, behind: 0, tie: 0, early: 0 }
  for (const m of matches) {
    const cut = m.cuts.find((c) => c.phase === 2)
    if (!cut) {
      result.early++
      continue
    }
    const [b, o] = cut[field]
    if (b === o) result.tie++
    else if (m.winner === null) result.draw++
    else if (m.winner === (b > o ? 0 : 1)) result.ahead++
    else result.behind++
  }
  return result
}

export function contractionPage(final, before, after, teams) {
  assert.deepEqual([final.length, before.length, after.length], [8, 16, 16])
  const groups = [
    ["Finals", final.map(sample)],
    ["Initial", before.map(sample)],
    ["Revised", after.map(sample)],
  ]
  const matches = groups.flatMap(([, group]) => group)
  const comparisons = groups.map(([label, group]) => ({
    label,
    center: leaders(group, "center"),
    active: leaders(group, "after"),
  }))
  const data = JSON.stringify({
    matches,
    comparisons,
    teams,
    sprites: studySprites(),
    splits: ["r1", "r2"].map((id) => practiceSplit(matches, id)),
  }).replaceAll("<", "\\u003c")
  const template = readFileSync(
    new URL("contraction.html", import.meta.url),
    "utf8",
  )
  const marker = /\/\*DATA\*\/\s*null/
  assert(marker.test(template))
  return template.replace(marker, () => data)
}
