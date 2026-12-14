import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { causes } from "../execute.ts"
import {
  parsePracticeChronicle,
  buildReadyReplayFromChronicle,
} from "../../../apps/web/app/matches/replay-ready.ts"
import { digest, identity } from "./schedule.mjs"
import { dir, modes, roster } from "./study.mjs"

const read = (file) => JSON.parse(readFileSync(file))
export function revisions() {
  const hashes = read(dir + "/roster.json")
  for (const orders of ["json-v1", "structured-v1"])
    for (const [name, source] of Object.entries(roster(orders)))
      assert.equal(hashes[orders][name], digest(source))
  return hashes
}
export function evidence(row, hashes, directory = dir) {
  const stem = directory + "/" + row.key
  if (!existsSync(stem + ".json")) return { status: "missing" }
  const match = read(stem + ".json")
  assert.deepEqual(match, identity(row, hashes))
  if (existsSync(stem + ".error")) {
    assert(!existsSync(stem + ".gz"))
    return { status: "system" }
  }
  if (!existsSync(stem + ".gz")) return { status: "unfinished" }
  const raw = gunzipSync(readFileSync(stem + ".gz"))
  const c = JSON.parse(raw)
  const r = c.reproducibility
  assert.equal(r.matchId, match.matchId)
  assert.equal(r.arenaVariantId, match.arenaVariant.id)
  assert.equal(r.seed, match.seed)
  assert.deepEqual(r.strategyRevisionIds, [
    match.bottomStrategyRevisionId,
    match.topStrategyRevisionId,
  ])
  assert.equal(
    c.events.find((e) => e.type === "ACTIVATION_STARTED").context
      .actingPlayerId,
    row.slot.initialInitiativePlayerId,
  )
  assert.equal(c.events.at(-1).type, "MATCH_ENDED")
  const violations = c.events.filter(
    (e) => e.type === "RUNTIME_VIOLATION",
  ).length
  const outcome = c.snapshots.at(-1).outcome
  assert(["DRAW", "WIN"].includes(outcome.type))
  const result =
    outcome.type === "DRAW"
      ? "D"
      : outcome.winnerPlayerId === "player:duel:a"
        ? "W"
        : "L"
  return {
    status: violations ? "violation" : "ok",
    c,
    hash: digest(raw),
    result,
    violations,
  }
}

export function publicReplay(c) {
  const { metadata } = parsePracticeChronicle(c.reproducibility.matchId, c)
  const replay = buildReadyReplayFromChronicle({ chronicle: c, metadata })
  assert.equal(replay.status, "ready", replay.message)
  assert.equal(replay.mode, "public")
  assert.doesNotMatch(
    JSON.stringify(replay),
    /"(objectivePayload|objective|strategyMemory|soldierMemory|source|awarenessGrid|privateRef|ownerPrivate|UNKNOWN)"/,
  )
  return replay
}

const step = { UP: [0, -1], RIGHT: [1, 0], DOWN: [0, 1], LEFT: [-1, 0] }
const near = (c) => Math.abs(c.dx) + Math.abs(c.dy) === 1
const at = (cells, x, y) =>
  cells.find((c) => c.absoluteX === x && c.absoluteY === y)
export function decisions(c, row) {
  const actions = []
  const previous = new Map()
  const voluntary = new Set()
  const coordinates = (x, y) => x + "," + y
  for (const e of c.events) {
    if (e.type === "SOLDIER_STONED" && e.payload.reason === "TURN_TO_STONE") {
      const actor = actions.at(-1)
      assert.equal(actor.soldier, e.payload.soldierId)
      voluntary.add(coordinates(actor.x, actor.y))
    }
    if (e.type !== "ACTION_EMITTED") continue
    const {
      actingPlayerId: owner,
      soldierId: soldier,
      activationId: id,
      cycleIndex,
      phaseNumber: phase,
      roundNumber: round,
    } = e.context
    const before = c.events[e.sequence - 1]
    assert.equal(before.type, "AWARENESS_GRID_OBSERVED")
    assert.equal(before.context.soldierId, soldier)
    const {
      awarenessGrid: { cells },
      objectivePayload: order,
    } = c.private.byPlayerId[owner][before.privateRef]
    const role = owner === "player:duel:a" ? row.a : row.b
    if (role === "local") assert.equal(order, undefined)
    else if (modes[row.arm].orders === "structured-v1")
      assert.deepEqual(Object.keys(order), ["targetX", "targetY", "signal"])
    const shadow = cells.filter((c) => c.contents === "UNKNOWN")
    if (modes[row.arm].visibility === "clear-v1") assert.equal(shadow.length, 0)
    const { absoluteX: x, absoluteY: y, facing } = cells[12]
    const { type, direction } = e.payload.action
    const effect = c.events[e.sequence + 1].type
    const push = effect === "PUSH_RESOLVED" || effect === "PUSH_BLOCKED"
    const [dx, dy] = step[direction] ?? [0, 0]
    const landing = push
      ? at(cells, x + 2 * dx, y + 2 * dy).contents
      : undefined
    const [fx, fy] = step[facing]
    const options = cells
      .filter((p) => {
        if (!near(p) || p.contents !== "ENEMY_ACTIVE") return false
        const [u, v] = step[p.facing]
        return u * p.dx + v * p.dy === 0
      })
      .map((p) => at(cells, x + 2 * p.dx, y + 2 * p.dy).contents)
    const hiddenOption = options.includes("UNKNOWN")
    const visibleBlock = options.some(
      (t) => !["EMPTY", "WALL", "UNKNOWN"].includes(t),
    )
    const prev = previous.get(id)
    const reveal =
      prev?.sideStep && prev.toX === x && prev.toY === y
        ? cells.filter(
            (p) =>
              p.contents === "ENEMY_ACTIVE" &&
              at(prev.cells, p.absoluteX, p.absoluteY)?.contents === "UNKNOWN",
          )
        : []
    const d = {
      seq: e.sequence,
      phase,
      round,
      cycle: cycleIndex + 1,
      soldier,
      role,
      x,
      y,
      facing,
      type,
      direction,
      effect,
      landing,
      hiddenOption,
      visibleBlock,
      stamp: [id, cycleIndex, soldier, type, direction].join("/"),
      contact: cells.some((c) => near(c) && c.contents === "ENEMY_ACTIVE"),
      sideStep:
        type === "MOVE" &&
        effect === "MOVE_ADVANCED" &&
        fx * dx + fy * dy === 0,
      toX: x + dx,
      toY: y + dy,
      reveal: reveal.length,
      rearAfterReveal:
        type === "MOVE" &&
        (effect === "MOVE_ADVANCED" || effect === "PUSH_RESOLVED") &&
        reveal.some((p) => {
          const [u, v] = step[p.facing]
          return p.dx - u === dx && p.dy - v === dy
        }),
      repeatBlock:
        effect === "PUSH_BLOCKED" &&
        prev?.effect === "PUSH_BLOCKED" &&
        prev.direction === direction &&
        prev.x === x &&
        prev.y === y,
      screen: shadow.some((p) =>
        voluntary.has(
          coordinates(x + Math.trunc(p.dx / 2), y + Math.trunc(p.dy / 2)),
        ),
      ),
      cells,
      order,
      shadow: shadow.length,
    }
    actions.push(d)
    previous.set(id, d)
  }
  return actions
}

export function metrics(c, actions) {
  const count = (fn) => actions.filter(fn).length
  const tallies = causes(
    c.events,
    new Set(c.snapshots[0].board.soldiers.map((s) => s.id)),
  )
  assert.equal(
    tallies.active,
    c.snapshots.at(-1).board.soldiers.filter((s) => s.status === "ACTIVE")
      .length,
  )
  assert.equal(
    tallies.pushes,
    count((d) => d.effect === "PUSH_RESOLVED"),
  )
  const blocked = count((d) => d.effect === "PUSH_BLOCKED")
  assert.equal(
    blocked,
    c.events.filter((e) => e.type === "PUSH_BLOCKED").length,
  )
  return {
    ...tallies,
    decisions: actions.length,
    contact: count((d) => d.contact),
    blocked,
    blindSuccess: count(
      (d) => d.landing === "UNKNOWN" && d.effect === "PUSH_RESOLVED",
    ),
    blindBlock: count(
      (d) => d.landing === "UNKNOWN" && d.effect === "PUSH_BLOCKED",
    ),
    hiddenOption: count((d) => d.hiddenOption),
    visibleBlock: count((d) => d.visibleBlock),
    shadow: count((d) => d.shadow),
    screen: count((d) => d.screen),
    reveal: count((d) => d.reveal),
    rearAfterReveal: count((d) => d.rearAfterReveal),
    repeatBlock: count((d) => d.repeatBlock),
    sideStep: count((d) => d.sideStep),
  }
}
