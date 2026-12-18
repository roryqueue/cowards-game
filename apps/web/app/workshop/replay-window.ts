import { replayView } from "../matches/perspective.js"
import {
  type Perspective,
  revisionCoordinates,
  soloPracticeCondition,
} from "@cowards/spec"
import type { ReplayReadyDto } from "../matches/types.js"
import { caption } from "../matches/[matchId]/replay/exchanges.js"
import { matchStory, stats } from "../matches/[matchId]/replay/match-story.js"

// Reuse the spectator projection. Never copy raw event payloads or owner views.
export function replayWindow(
  data: ReplayReadyDto,
  sequence: number,
  perspective: Perspective = "spectator",
  options: { recover?: boolean; through?: number } = {},
) {
  if (data.mode !== "public" || data.projection.viewer.access !== "public")
    return null
  data = replayView(data, perspective)
  const story = matchStory(data)
  if (!story) return null
  const { timeline, states, metadata } = data
  const requested = sequence
  const { through } = options
  const visible = timeline.flatMap((e, i) =>
    e.privacy === "public" ? [i] : [],
  )
  const last = visible.at(-1)
  if (last === undefined || sequence < 0) return null
  const position = visible.findIndex((i) => timeline[i]!.sequence >= sequence)
  const cursor = position < 0 ? visible.length - 1 : position
  const index = visible[cursor]!
  sequence = timeline[index]!.sequence
  if (sequence !== requested && !options.recover) return null
  if (through !== undefined && (sequence < requested || sequence > through))
    return null
  const adjacent = (at: number) =>
    visible[at] === undefined ? null : timeline[visible[at]]!.sequence
  const events = []
  let nextSequence = null
  for (let i = index; i < timeline.length; i++) {
    const event = timeline[i]!
    if (through !== undefined && event.sequence > through) break
    if (
      event.privacy !== "public" ||
      (through === undefined &&
        i !== index &&
        !story.visible.has(i) &&
        event.type !== "ACTION_EMITTED")
    )
      continue
    if (events.length === 24) {
      nextSequence = event.sequence
      break
    }
    const p = event.payload
    const action =
      event.type === "ACTION_EMITTED" &&
      p &&
      typeof p === "object" &&
      !Array.isArray(p)
        ? p.action
        : null
    events.push({
      sequence: event.sequence,
      type: event.type,
      phase: event.context.phaseNumber,
      round: event.round,
      cycle: event.cycle,
      soldier: event.context.soldierId,
      fact:
        action && typeof action === "object" && !Array.isArray(action)
          ? [action.type, action.direction].filter(Boolean).join(" ")
          : caption(data, i),
    })
  }
  return {
    matchId: metadata.matchId,
    perspective,
    coordinateModes: {
      bottom: revisionCoordinates(
        data.projection.reproducibility.strategyRevisionIds[0] ?? "",
      ),
      top: revisionCoordinates(
        data.projection.reproducibility.strategyRevisionIds[1] ?? "",
      ),
    },
    arena: metadata.arenaVariantId,
    firstTeam: practiceFirstTeam(data),
    blue: metadata.bottomPlayerId,
    orange: metadata.topPlayerId,
    result: story.result,
    finalActive: story.active,
    stats: stats.map((name) => ({
      name,
      count: story.events[name].length,
      firstSequence: timeline[story.events[name][0]?.index ?? -1]?.sequence,
    })),
    sequence,
    navigation: {
      requested,
      first: timeline[visible[0]!]!.sequence,
      last: timeline[last]!.sequence,
      previous: adjacent(cursor - 1),
      following: adjacent(cursor + 1),
    },
    before: states[index - 1]?.board ?? null,
    after: states[index]!.board,
    events,
    nextSequence,
  }
}

// Only counts, side labels and public sequence numbers leave this projection.
export function scouting(data: ReplayReadyDto) {
  if (data.mode !== "public") return null
  const totals = () => ({
    pushes: 0,
    blocked: 0,
    losses: {
      backstab: 0,
      noAdvance: 0,
      voluntaryStone: 0,
      contraction: 0,
      pushedOff: 0,
      walkedOff: 0,
      other: 0,
    },
  })
  const sides = { Blue: totals(), Orange: totals() }
  const phases = []
  const reversals = []
  const gone = new Set<string>()
  let leader = 0
  const reasons = new Map<string, keyof typeof sides.Blue.losses>([
    ["BACKSTAB", "backstab"],
    ["NO_ADVANCE", "noAdvance"],
    ["TURN_TO_STONE", "voluntaryStone"],
    ["BOARD_CONTRACTION", "contraction"],
    ["PUSHED_OFF_BOARD", "pushedOff"],
    ["MOVED_OFF_BOARD", "walkedOff"],
  ])
  for (const [i, e] of data.timeline.entries()) {
    if (e.privacy !== "public") continue
    const board = data.states[i]!.board
    const p =
      e.payload && typeof e.payload === "object" && !Array.isArray(e.payload)
        ? e.payload
        : {}
    const side = (owner: string) =>
      owner === data.metadata.bottomPlayerId ? "Blue" : "Orange"
    const unit = board.soldiers.find((s) => s.id === p.soldierId)
    if (unit) {
      const team = sides[side(unit.ownerPlayerId)]
      if (e.type === "PUSH_RESOLVED") team.pushes++
      if (e.type === "PUSH_BLOCKED") team.blocked++
      if (
        (e.type === "SOLDIER_STONED" || e.type === "SOLDIER_FELL") &&
        !gone.has(unit.id)
      ) {
        gone.add(unit.id)
        team.losses[reasons.get(String(p.reason)) ?? "other"]++
      }
    }
    if (
      ![
        "CYCLE_ENDED",
        "CONTRACTION_RESOLVED",
        "MATCH_ENDED",
        "ROUND_STARTED",
      ].includes(e.type)
    )
      continue
    const active = { Blue: 0, Orange: 0 },
      center = { Blue: 0, Orange: 0 }
    for (const s of board.soldiers)
      if (s.status === "ACTIVE" && s.position) {
        const k = side(s.ownerPlayerId)
        active[k]++
        if ([5, 6].includes(s.position.x) && [5, 6].includes(s.position.y))
          center[k]++
      }
    const lead = active.Blue - active.Orange
    if (lead * leader < 0) reversals.push(e.sequence)
    if (lead) leader = lead
    if (
      e.type === "MATCH_ENDED" ||
      (e.type === "ROUND_STARTED" &&
        e.context.roundNumber === 1 &&
        (e.context.phaseNumber ?? 0) > 1)
    )
      phases.push({ sequence: e.sequence, active, center })
  }
  return { sides, phases, reversals }
}

// Both arenas and all practice schedules use the same two replay seeds.
export function practiceFirstTeam(data: ReplayReadyDto) {
  const { seed } = data.projection.reproducibility
  if (seed === soloPracticeCondition("bottom").seed) return "Blue"
  if (seed === soloPracticeCondition("top").seed) return "Orange"
  return undefined
}
