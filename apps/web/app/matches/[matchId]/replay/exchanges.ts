import type { ReplayReadyDto, ReplayTimelineEntryDto } from "../../types.js"
import { replayMomentSoldier } from "./replay-board-model.js"

type Recording = Pick<ReplayReadyDto, "metadata" | "states" | "timeline">

export function activeCounts(data: Recording, index: number) {
  const count = { Blue: 0, Orange: 0 }
  for (const unit of data.states[index]!.board.soldiers) {
    if (unit.status !== "ACTIVE") continue
    if (unit.ownerPlayerId === data.metadata.bottomPlayerId) count.Blue++
    if (unit.ownerPlayerId === data.metadata.topPlayerId) count.Orange++
  }
  return count
}

function payload(event: ReplayTimelineEntryDto) {
  const p = event.payload
  return event.privacy === "public" &&
    p &&
    typeof p === "object" &&
    !Array.isArray(p)
    ? p
    : {}
}

export function label(data: Recording, id: unknown) {
  const units = data.states[0]!.board.soldiers
  const unit = units.find((s) => s.id === id)
  if (!unit) return "Soldier"
  const n =
    units.filter((s) => s.ownerPlayerId === unit.ownerPlayerId).indexOf(unit) +
    1
  return (
    (unit.ownerPlayerId === data.metadata.bottomPlayerId
      ? "Blue "
      : "Orange ") + n
  )
}

function lead(data: Recording, index: number) {
  const { Blue, Orange } = activeCounts(data, index)
  return Blue - Orange
}

// Public captions use only the displayed event and its preceding position.
// Prompts intentionally don't name the result, even on a manual See before.
export function caption(
  data: Recording,
  index: number,
  before = false,
): string {
  const event = data.timeline[index]!
  if (event.privacy !== "public") return "Private detail omitted."
  const p = payload(event)
  const actor = label(data, p.soldierId ?? event.context.soldierId)
  if (before) {
    if (event.type === "CONTRACTION_RESOLVED")
      return "The rim is about to disappear. Who’s still on it?"
    if (event.type === "MATCH_ENDED")
      return "Count the ACTIVE Soldiers. Who’s left?"
    if (event.type === "BACKSTAB_RESOLVED")
      return "Which way are they facing? Whose back is exposed?"
    if (event.type === "PUSH_RESOLVED" || event.type === "PUSH_BLOCKED")
      return (
        actor +
        " approaches from the side. Is there room beyond " +
        label(data, p.targetSoldierId) +
        "?"
      )
    if (event.type === "SOLDIER_FELL" && p.reason === "NO_ADVANCE")
      return "Who still needs an Advance?"
    if (event.type === "SOLDIER_FELL")
      return actor + " is near the edge. Where is the next square?"
    if (event.type === "SOLDIER_STONED")
      return "Watch " + actor + ". Will this Soldier stay ACTIVE?"
    if (!event.context.soldierId) return "Watch how the position changes."
    return actor + " is up. Can this Soldier Advance?"
  }
  switch (event.type) {
    case "MOVE_ADVANCED": {
      if (p.advanceCredit === false)
        return (
          actor +
          " returns to the previous departure square. No Advance credit for this MOVE."
        )
      const prior = data.timeline[index - 1]
      if (prior?.type === "PUSH_RESOLVED" && sameCycle(prior, event))
        return actor + " Advances into the gap. Whose back is exposed there?"
      const facing = data.states[index]!.board.soldiers.find(
        (s) => s.id === p.soldierId,
      )?.facing
      return (
        actor + " Advances" + (facing ? " " + facing.toLowerCase() : "") + "."
      )
    }
    case "TURN_RESOLVED": {
      const facing = data.states[index - 1]?.board.soldiers.find(
        (s) => s.id === p.soldierId,
      )?.facing
      return facing && facing === p.direction
        ? actor + " holds position facing " + facing.toLowerCase() + "."
        : actor + " turns in place. Check the new rear square."
    }
    case "MOVE_BLOCKED":
    case "PUSH_BLOCKED":
      return actor + " is blocked. One Cycle spent without an Advance."
    case "PUSH_RESOLVED":
      return (
        actor +
        " pushes " +
        label(data, p.targetSoldierId) +
        (p.pushedOffBoard
          ? " off the board!"
          : " sideways. Watch the landing square.")
      )
    case "BACKSTAB_RESOLVED": {
      const victims = data.states[index]!.board.soldiers.filter(
        (s) =>
          s.status === "STONE" &&
          data.states[index - 1]?.board.soldiers.some(
            (t) => t.id === s.id && t.status === "ACTIVE",
          ),
      )
      if (victims.length > 1) {
        const [a, b] = victims
        const pairs = Array.isArray(p.pairs) ? p.pairs : []
        const hit = (from: string, to: string) =>
          pairs.some(
            (pair) =>
              pair &&
              typeof pair === "object" &&
              !Array.isArray(pair) &&
              pair.attackerId === from &&
              pair.victimId === to,
          )
        if (
          victims.length === 2 &&
          a &&
          b &&
          hit(a.id, b.id) &&
          hit(b.id, a.id)
        )
          return (
            label(data, a.id) +
            " and " +
            label(data, b.id) +
            " were back-to-back. Both turn to STONE together!"
          )
        return (
          "Backstab! " + victims.length + " Soldiers turn to STONE together."
        )
      }
      const pair = Array.isArray(p.pairs) ? p.pairs[0] : null
      if (pair && typeof pair === "object" && !Array.isArray(pair))
        return (
          label(data, pair.attackerId) +
          " caught " +
          label(data, pair.victimId) +
          " from behind. Backstab → STONE."
        )
      return "Backstab check"
    }
    case "SOLDIER_STONED":
      return (
        actor +
        (p.reason === "NO_ADVANCE"
          ? " ends the Activation without an Advance. STONE!"
          : p.reason === "TURN_TO_STONE"
            ? " chooses STONE and can no longer act."
            : " is now STONE.")
      )
    case "SOLDIER_FELL":
      if (p.reason === "NO_ADVANCE")
        return (
          actor +
          " is FALLEN. All selected ACTIVE Soldiers without an Advance leave together at Round end."
        )
      return actor + " is FALLEN and out of play."
    case "CONTRACTION_RESOLVED": {
      const old = lead(data, index - 1),
        now = lead(data, index)
      if (old * now < 0)
        return (
          "The rim falls away. " +
          (now > 0 ? "Blue" : "Orange") +
          " takes the ACTIVE lead!"
        )
      const prev = activeCounts(data, index - 1),
        next = activeCounts(data, index)
      return (
        "Contraction! ACTIVE lost · Blue " +
        (prev.Blue - next.Blue) +
        " / Orange " +
        (prev.Orange - next.Orange)
      )
    }
    case "RUNTIME_VIOLATION":
      return "Runtime violation. Check the public event."
    case "MATCH_STARTED":
      return "Match start · Keep an eye on the square behind each Soldier."
    default:
      return event.context.soldierId ? actor + " · " + event.label : event.label
  }
}

export interface Beat {
  index: number
  prompt?: number
  focus: string | null
  ms: number
}
export interface Exchange {
  start: number
  end: number
  beats: Beat[]
}

function sameCycle(a: ReplayTimelineEntryDto, b: ReplayTimelineEntryDto) {
  return (
    a.context.activationId !== undefined &&
    a.context.activationId === b.context.activationId &&
    a.context.cycleIndex !== undefined &&
    a.context.cycleIndex === b.context.cycleIndex
  )
}

// Only connect consecutive visible effects of one recorded action. A Push,
// the mover's Advance and the Cycle-end scan have distinct coordinates.
export function exchanges(data: Recording, visible: Set<number>) {
  const { timeline } = data
  const indices = [...visible].filter((i) => i > 0 && i < timeline.length - 1)
  const candidates: (Exchange & { kind: string; weight: number })[] = []
  for (let k = 0; k < indices.length; k++) {
    const start = indices[k]!
    const event = timeline[start]!
    const effects = [start]
    while (k + 1 < indices.length) {
      const next = indices[k + 1]!,
        result = timeline[next]!
      const cleanup =
        result.type === "SOLDIER_STONED" &&
        payload(result).reason === "NO_ADVANCE" &&
        event.context.activationId !== undefined &&
        event.context.activationId === result.context.activationId &&
        payload(result).soldierId === payload(event).soldierId
      if (
        !cleanup &&
        !(
          sameCycle(event, result) &&
          ((event.type === "PUSH_RESOLVED" &&
            result.type === "MOVE_ADVANCED") ||
            (result.type === "BACKSTAB_RESOLVED" &&
              payload(result).boundary === "cycle-end"))
        )
      )
        break
      effects.push(next)
      k++
    }
    const end = effects.at(-1)!
    const last = timeline[end]!
    const push = event.type === "PUSH_RESOLVED"
    const scan = last.type === "BACKSTAB_RESOLVED"
    const contraction = event.type === "CONTRACTION_RESOLVED"
    const cleanup = payload(last).reason === "NO_ADVANCE"
    const reversal = contraction && lead(data, start - 1) * lead(data, end) < 0
    // A Push over the edge and a setup for a Backstab tell different stories.
    const kind = push
      ? payload(event).pushedOffBoard
        ? "push-off"
        : "push"
      : scan
        ? "backstab"
        : cleanup
          ? "cleanup"
          : last.type
    let weight = 0
    if (reversal) weight = 12
    else if (push && (scan || payload(event).pushedOffBoard)) weight = 11
    else if (cleanup) weight = 10
    else if (scan) weight = 9
    else if (push) weight = 8
    else if (contraction) weight = 7
    else if (last.type === "SOLDIER_FELL") weight = 6
    else if (
      last.type === "SOLDIER_STONED" ||
      last.type === "RUNTIME_VIOLATION"
    )
      weight = 5
    else if (event.type === "MOVE_ADVANCED") weight = 2
    if (!weight) continue
    const focus = event.context.soldierId ?? replayMomentSoldier(event)
    const beats: Beat[] = []
    const prior = indices[k - effects.length]
    if (prior && timeline[prior]!.type === "MOVE_ADVANCED" && prior < start - 1)
      beats.push({
        index: prior,
        focus: replayMomentSoldier(timeline[prior]!),
        ms: 1100,
      })
    beats.push({ index: start - 1, prompt: start, focus, ms: 2400 })
    for (const index of effects)
      beats.push({
        index,
        focus: replayMomentSoldier(timeline[index]!),
        ms: index === end ? 3150 : 1550,
      })
    candidates.push({ kind, weight, start, end, beats })
  }

  // Cover different kinds of play before repeating one. Keep the opener
  // and the last loss when possible, with a hard budget for long Matches.
  const chosen: Exchange[] = []
  const kinds = new Set<string>()
  let duration = 0
  const add = (clip: (typeof candidates)[number]) => {
    const ms = clip.beats.reduce((sum, b) => sum + b.ms, 0)
    if (chosen.length >= 7 || duration + ms > 54000 || chosen.includes(clip))
      return
    chosen.push(clip)
    kinds.add(clip.kind)
    duration += ms
  }
  if (candidates[0]) add(candidates[0])
  const ranked = [...candidates].sort((a, b) => b.weight - a.weight)
  for (const clip of ranked) if (!kinds.has(clip.kind)) add(clip)
  const finalLoss = [...candidates].reverse().find((c) => c.weight >= 5)
  if (finalLoss) add(finalLoss)
  for (const clip of ranked) if (clip.weight >= 7 && duration < 32000) add(clip)
  chosen.sort((a, b) => a.start - b.start)
  const end = timeline.length - 1
  const finale = {
    start: end,
    end,
    beats: [
      { index: Math.max(0, end - 1), focus: null, prompt: end, ms: 2000 },
      { index: end, focus: null, ms: 2500 },
    ],
  }
  return { clips: [...chosen, finale], exchanges: candidates }
}
