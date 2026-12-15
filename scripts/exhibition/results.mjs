import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { practiceEvidence } from "./feedback.mjs"
import { game } from "../balance/arenas/frames.mjs"
import { studySprites } from "../balance/arenas/sprites.mjs"
import {
  legacyBrief,
  matrix,
  pairMatrix,
  pairsBrief,
  repeatKeys,
  calibratedBrief,
  rivalIds,
  opponentNames,
  soldiers,
} from "./design.mjs"
import { read } from "./session.mjs"
import { verify, rawBytes, rawPath } from "./evidence.mjs"

export const arenas = ["smoke", "standard-cross"]
export const arenaName = (arena) =>
  arena === "smoke" ? "Smoke" : "Standard Cross"
export const condition = (row) =>
  (row.bottom === row.a ? "Blue" : "Orange") +
  " · " +
  (row.slot.initialInitiativePlayerId === "player:duel:a" ? "first" : "second")
export const points = { W: 1, D: 0.5, L: 0 }
// Practice covers all four conditions per model across two authors.
// Check the exact assignment before combining their complementary starts.
export function practiceScore(rows, stage, model, rival) {
  assert(["initial", "revision"].includes(stage))
  const calibrated = rivalIds(true).includes(rival)
  assert(["a", "b"].includes(model) && rivalIds(calibrated).includes(rival))
  const selected = (r) => r.a[0] === model && r.b === rival
  const group = rows.filter(selected)
  const expected = pairMatrix(stage, calibrated).filter(selected)
  if (
    group.length !== expected.length ||
    !expected.every((e) =>
      group.some(
        (r) =>
          r.stage === stage &&
          r.a === e.a &&
          r.arena === e.arena &&
          r.slot.ordinal === e.slot.ordinal &&
          condition(r) === condition(e),
      ),
    )
  )
    return null
  return fourStarts(group, false)
}
// Compare opponents only within the same submission, side and initiative.
export function practiceContrast(rows, stage, calibrated) {
  const [left, right] = rivalIds(calibrated)
  const groups = ["a", "b"].flatMap((model) =>
    [left, right].map((rival) => practiceScore(rows, stage, model, rival)),
  )
  if (!groups.every(Boolean)) return null
  const different = []
  for (const entry of rows.filter((r) => r.b === left)) {
    const other = rows.find(
      (r) =>
        r.a === entry.a && r.b === right && condition(r) === condition(entry),
    )
    if (entry.result !== other.result) different.push([entry, other])
  }
  return {
    points: groups.reduce((sum, group) => sum + group.points, 0),
    different,
  }
}
export function score(rows, reverse = false) {
  if (
    new Set(rows.map((r) => [r.stage, r.a, r.b, r.arena].join("/"))).size !== 1
  )
    return null
  return fourStarts(rows, reverse)
}
function fourStarts(rows, reverse) {
  if (
    rows.length !== 4 ||
    rows.some((r) => r.status !== "ok" || !Object.hasOwn(points, r.result)) ||
    new Set(rows.map(condition)).size !== 4
  )
    return null
  const count = (value) => rows.filter((r) => r.result === value).length
  const wins = count(reverse ? "L" : "W"),
    draws = count("D"),
    losses = 4 - wins - draws
  return { wins, draws, losses, points: wins + draws / 2 }
}
export const total = (groups) =>
  groups.length === 2 && groups.every(Boolean)
    ? (groups[0].points + groups[1].points) / 8
    : null

function project(row, replay, names) {
  const { stage, a, arena, slot, arenaVariant } = row
  const events = replay.projection.events
  const key = [
    stage === "calibration" || stage === "counter"
      ? row.b
      : rivalIds(true).includes(row.b)
        ? stage + row.b
        : stage,
    stage !== "calibration" && row.b === "pincer" ? a + "pincer" : a,
    slot.ordinal,
    arena === "smoke" ? "smoke" : "cross",
  ].join("-")
  const setup = { soldiers, terrainStones: arenaVariant.terrainStones }
  const view = game(
    { ...row, key, setup, bottom: names[row.bottom], top: names[row.top] },
    replay,
  )
  const actions = events
    .filter(
      (e) =>
        e.type === "ACTION_EMITTED" &&
        e.context.actingPlayerId === "player:duel:a",
    )
    .map((e) => {
      const { type, direction } = e.payload.action
      return {
        sequence: e.sequence,
        text: [
          e.context.soldierId
            .replace("bottom-soldier-", "Blue ")
            .replace("top-soldier-", "Orange "),
          type,
          direction,
        ]
          .filter(Boolean)
          .join(" "),
      }
    })
  const side = row.bottom === a ? "bottom" : "top"
  const count = (type, reason) =>
    events.filter(
      (e) =>
        e.type === type &&
        e.payload.soldierId?.startsWith(side) &&
        (!reason || e.payload.reason === reason),
    ).length
  const summary = {
    pushes: count("PUSH_RESOLVED"),
    backstabsTaken: count("SOLDIER_STONED", "BACKSTAB"),
    noAdvance: count("SOLDIER_STONED", "NO_ADVANCE"),
  }
  return {
    view,
    actions,
    summary,
    practice: practiceEvidence(replay, side),
    ...(["final", "calibration", "counter"].includes(stage)
      ? { rival: practiceEvidence(replay, side === "top" ? "bottom" : "top") }
      : {}),
  }
}
export function results(dir, state, stage, inspect) {
  const manifest = stage === "final" ? "revision" : stage
  const rows = state[manifest]
    ? read(dir + "/" + manifest + ".json").rows.filter((r) => r.stage === stage)
    : state.paired
      ? pairMatrix(stage, state.roster)
      : matrix(stage)
  return rows.map((row) => {
    const attempt = state.attempts[row.key]
    if (!attempt) return { ...row, status: "missing" }
    if (!["ok", "player violation"].includes(attempt.status))
      return { ...row, status: attempt.status }
    if (!existsSync(rawPath(dir, row.key)))
      return { ...row, status: "missing recording" }
    let replay, result
    try {
      const checked = verify(row, rawBytes(dir, row.key))
      replay = checked.replay
      const { record } = checked
      assert.deepEqual(record, attempt)
      const names = {
        ...Object.fromEntries(
          Object.entries(state.entries[manifest]).map(([seat, entry]) => [
            seat,
            entry.alias,
          ]),
        ),
        ...opponentNames,
      }
      result = { ...row, ...record, ...project(row, replay, names) }
    } catch {
      return { ...row, status: "integrity failure" }
    }
    if (inspect) result.trace = inspect(replay, result.view)
    return result
  })
}
export function repeats(dir, state) {
  const keys = repeatKeys(state)
  return keys.map((key) => {
    const check = state.attempts["repeat-" + key]
    if (!check) return "missing"
    if (!check.sha || check.status !== "ok") return check.status
    try {
      const bytes = rawBytes(dir, key)
      if (
        bytes.equals(rawBytes(dir, "repeat-" + key)) &&
        check.sha === state.attempts[key].sha
      )
        return "identical"
    } catch {
      return "missing recording"
    }
    return "integrity failure"
  })
}
export function viewer(rows, version = legacyBrief) {
  const stages = { initial: "Initial", revision: "Revised", final: "Final" }
  const games = rows
    .filter((r) => r.view)
    .map((r) =>
      version === calibratedBrief && stages[r.stage]
        ? { ...r.view, stage: stages[r.stage] }
        : r.view,
    )
  const openings = matrix("initial")
    .filter(
      (r) =>
        r.a === "alpha" &&
        !r.slot.ordinal &&
        (![pairsBrief, calibratedBrief].includes(version) ||
          r.arena === "smoke"),
    )
    .map((r) => ({
      name: r.arenaVariant.name,
      key: r.arena === "smoke" ? "smoke" : "cross",
      terrain: r.arenaVariant.terrainStones,
      pieces: soldiers.map(
        ({ position: { x, y }, facing }) =>
          (12 * y + x) * 5 + (facing === "UP" ? 0 : 2),
      ),
    }))
  const data = JSON.stringify({
    games,
    openings,
    sprites: studySprites(),
    study: "arenas",
  }).replaceAll("<", "\\u003c")
  assert.doesNotMatch(
    data,
    /"(objective|objectivePayload|strategyMemory|soldierMemory|awarenessGrid|source|privateRef|private|diagnostics|UNKNOWN)"/i,
  )
  // Use the offline viewer without importing any of the historical study data.
  const template = readFileSync(
    new URL("../balance/arenas/viewer.html", import.meta.url),
    "utf8",
  )
  assert(template.includes("/*DATA*/") && template.includes("const clips ="))
  return template
    .replace(
      /const clips =[\s\S]*?for \(const \[target, name\] of clips\)/,
      `const clips = []
 for(const option of el("match").options){
 const g=games.find(g=>g.key.startsWith(option.value+"-"))
 const [stage,,n]=option.value.split("-")
 option.textContent=${version === calibratedBrief ? '(g.stage ? g.stage+" · " : "")+g.bottom+" vs "+g.top+" · "+g.first+" first"' : 'stage+" · "+n+" · "+g.bottom+" vs "+g.top'}
 }
 for (const [target, name] of clips)`,
    )
    .replace("Arena study", "Local replay")
    .replace("game?.art[", "game?.art?.[")
    .replace(
      "ARENA STUDY · V2.2",
      `<a style="color:#ffda77" href="index.html">← RESULTS · V${version === legacyBrief ? "2.4" : version === pairsBrief ? "2.6" : version === calibratedBrief ? "2.7" : "2.5"}</a>`,
    )
    .replace(/\/\*DATA\*\/\s*null/, () => data)
}
