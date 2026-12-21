import type { SoldierSnapshot } from "@cowards/spec"
import type { ReplayReadyDto, ReplayTimelineEntryDto } from "../../types.js"
import { LOCAL_WORKSHOP_PLAYER_ID } from "../../../workshop/workshop-client-state.js"

export interface PracticeChange {
  index: number
  confirmations: number[]
  sequence: number
  soldierId: string
  label: string
  cause: string
  before: string
  after: string
  remaining: number
}

export interface PracticeReview {
  side: "Blue" | "Orange"
  remaining: number
  opponentRemaining: number
  changes: PracticeChange[]
}

function publicPayload(event: ReplayTimelineEntryDto) {
  const payload = event.payload
  return event.privacy === "public" &&
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload)
    ? payload
    : {}
}

function explain(
  event: ReplayTimelineEntryDto,
  status: SoldierSnapshot["status"],
  facing: SoldierSnapshot["facing"] | undefined,
) {
  const reason = publicPayload(event).reason
  if (status === "FALLEN" && reason === "NO_ADVANCE")
    return [
      "No Advance",
      "Check this Soldier’s MOVEs for returns.",
      "All selected Soldiers still ACTIVE without credit were removed together at Round end.",
    ] as const
  if (status === "STONE") {
    if (event.type === "BACKSTAB_RESOLVED" || reason === "BACKSTAB")
      return [
        "Backstab",
        `${facing ? "The circled Soldier faces " + facing.toLowerCase() + "." : "Check the circled Soldier."} Who stands behind it? The attacker can face any direction.`,
        `An enemy stood directly behind the circled Soldier${facing ? " as it faced " + facing.toLowerCase() : ""}.`,
      ] as const
    if (reason === "NO_ADVANCE")
      return [
        "No Advance",
        "Check movement during this Activation.",
        "The Soldier ended its Activation without an Advance.",
      ] as const
    if (reason === "TURN_TO_STONE")
      return [
        "Chose STONE",
        "Watch the circled Soldier’s Action.",
        "The Strategy chose to turn this Soldier to STONE.",
      ] as const
    return [
      "STONE",
      "Watch the circled Soldier.",
      "It can no longer act.",
    ] as const
  }
  if (event.type === "CONTRACTION_RESOLVED" || reason === "BOARD_CONTRACTION")
    return [
      "Contraction",
      "Watch the edge as the board shrinks.",
      "The board shrank past the occupied squares.",
    ] as const
  if (event.type === "PUSH_RESOLVED" || reason === "PUSHED_OFF_BOARD")
    return [
      "Pushed off",
      "Check the space beyond the circled Soldier.",
      "A Push sent the Soldier off the board.",
    ] as const
  if (reason === "MOVED_OFF_BOARD")
    return [
      "Moved off",
      "Check the edge beside the circled Soldier.",
      "The Soldier moved off the board.",
    ] as const
  return ["Fall", "Watch the circled Soldier.", "It left the board."] as const
}

// Count changes in public board state. A Backstab, contraction or Push may
// remove several Soldiers before individual confirmation events are emitted.
// A later STONE → FALLEN transition never costs a second ACTIVE Soldier.
export function buildPracticeReview(
  data: Pick<
    ReplayReadyDto,
    "metadata" | "timeline" | "states" | "mode" | "competition"
  >,
): PracticeReview | null {
  const { metadata, timeline, states } = data
  const local = LOCAL_WORKSHOP_PLAYER_ID
  if (
    data.mode !== "public" ||
    data.competition ||
    (metadata.bottomPlayerId !== local && metadata.topPlayerId !== local)
  )
    return null
  const side = metadata.bottomPlayerId === local ? "Blue" : "Orange"
  const first = states[0]?.board
  const last = states.at(-1)?.board
  if (!first || !last || states.length !== timeline.length) return null
  const badges = new Map(
    first.soldiers
      .filter((s) => s.ownerPlayerId === local)
      .map((s, i) => [s.id, i + 1]),
  )
  if (!badges.size) return null
  const changes: PracticeChange[] = []
  const confirmations = new Map<
    string,
    { status: string; change: PracticeChange }
  >()
  for (let index = 1; index < timeline.length; index++) {
    const event = timeline[index]!
    const previous = states[index - 1]!
    const current = states[index]!
    if (
      previous.sequence !== timeline[index - 1]!.sequence ||
      current.sequence !== event.sequence
    )
      return null
    if (event.type === "SOLDIER_STONED" || event.type === "SOLDIER_FELL") {
      const id = publicPayload(event).soldierId
      const confirmed =
        typeof id === "string" ? confirmations.get(id) : undefined
      if (
        confirmed &&
        confirmed.status ===
          (event.type === "SOLDIER_STONED" ? "STONE" : "FALLEN")
      )
        confirmed.change.confirmations.push(index)
    }
    if (previous.board === current.board) continue
    const left = current.board.soldiers.filter(
      (s) =>
        s.status !== "ACTIVE" &&
        badges.has(s.id) &&
        !confirmations.has(s.id) &&
        previous.board.soldiers.some(
          (p) => p.id === s.id && p.status === "ACTIVE",
        ),
    )
    const focus = left[0]
    if (!focus) continue
    const remaining = current.board.soldiers.filter(
      (s) => s.ownerPlayerId === local && s.status === "ACTIVE",
    ).length
    const [cause, before, detail] = explain(
      event,
      focus.status,
      previous.board.soldiers.find((s) => s.id === focus.id)?.facing,
    )
    const numbers = left.map((s) => badges.get(s.id)).join(", ")
    const label = `${left.length > 1 ? "Soldiers" : "Soldier"} ${numbers}`
    const who = `${side} ${label}`
    const opponentAlsoLost = previous.board.soldiers.filter(
      (s) =>
        s.ownerPlayerId !== local &&
        s.status === "ACTIVE" &&
        current.board.soldiers.some(
          (t) => t.id === s.id && t.status !== "ACTIVE",
        ),
    ).length
    const simultaneous =
      opponentAlsoLost > 0
        ? ` ${side === "Blue" ? "Orange" : "Blue"} also lost ${opponentAlsoLost} ACTIVE ${opponentAlsoLost === 1 ? "Soldier" : "Soldiers"} at the same time.`
        : ""
    const change: PracticeChange = {
      index,
      sequence: event.sequence,
      confirmations: [],
      soldierId: focus.id,
      label,
      cause,
      remaining,
      before: `${who} · ${before}`,
      after: `${who} became ${focus.status}. ${detail}${simultaneous} ${side} has ${remaining} ACTIVE left.`,
    }
    changes.push(change)
    for (const soldier of left)
      confirmations.set(soldier.id, { status: soldier.status, change })
  }
  const active = last.soldiers.filter((s) => s.status === "ACTIVE")
  const remaining = active.filter((s) => s.ownerPlayerId === local).length
  return {
    side,
    changes,
    remaining,
    opponentRemaining: active.length - remaining,
  }
}
