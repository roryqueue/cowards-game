import { MAX_ACTIVATION_CYCLES, type ChroniclePublicEvent } from "@cowards/spec"
import type { ReplayStateDto } from "../../types.js"

export type Mark = number | "advanced" | "escape" | "expired"
export interface ChanceFrame {
  marks: ReadonlyMap<string, Mark>
  warning?: number
  escape?: string
  expired?: string
}

// One forward pass. A Cycle belongs to a particular slot, even when a
// different Soldier moves or dies during that Cycle. Never consult exits.
export function advanceTrack(
  states: readonly ReplayStateDto[],
  events: readonly ChroniclePublicEvent[],
): ChanceFrame[] {
  const slots = new Map<string, string>()
  let marks = new Map<string, Mark>()
  const warned = new Set<number>()
  return events.map(({ type, sequence, context, payload }, i) => {
    const state = states[i]
    const frame: ChanceFrame = { marks }
    const set = (id: string, value?: Mark) => {
      if (marks.get(id) === value) return
      if (marks === frame.marks) marks = new Map(marks)
      if (value === undefined) marks.delete(id)
      else marks.set(id, value)
    }
    const close = (id: string) => {
      slots.delete(id)
      set(id)
    }
    if (
      !state ||
      state.sequence !== sequence ||
      type === "ROUND_STARTED" ||
      type === "MATCH_ENDED" ||
      (i && events[i - 1]!.sequence + 1 !== sequence)
    ) {
      slots.clear()
      warned.clear()
      marks = new Map()
    }
    if (!state || state.sequence !== sequence) return { marks }
    for (const [id, mark] of marks) {
      if (mark === "escape") set(id, "advanced")
      if (mark === "expired") close(id)
    }
    const p =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload
        : {}
    const { soldierId: id, activationId, cycleIndex } = context
    if (id && activationId) {
      if (type === "ACTIVATION_STARTED") {
        slots.set(id, activationId)
        set(id, MAX_ACTIVATION_CYCLES)
      }
      if (slots.get(id) === activationId) {
        if (type === "ACTIVATION_ENDED" || type === "ACTIVATION_SKIPPED")
          close(id)
        const mark = marks.get(id)
        if (typeof mark === "number" && cycleIndex !== undefined) {
          const left = MAX_ACTIVATION_CYCLES - cycleIndex
          if (
            type === "RUNTIME_VIOLATION" ||
            (type === "MOVE_BLOCKED" && p.reason === "IMMEDIATE_REVERSAL")
          ) {
            set(id, 0)
          } else if (type === "MOVE_ADVANCED" && p.soldierId === id) {
            if (left === 1) frame.escape = id
            set(id, left === 1 ? "escape" : "advanced")
          } else if (
            type === "TURN_RESOLVED" ||
            type === "MOVE_BLOCKED" ||
            type === "PUSH_BLOCKED" ||
            type === "CYCLE_ENDED"
          ) {
            // A successful Push has its own subsequent MOVE_ADVANCED.
            set(id, Math.max(0, Math.min(mark, left - 1)))
          }
        }
      }
    }
    for (const s of state.board.soldiers) {
      if (s.status !== "ACTIVE") close(s.id)
      if (
        type === "SOLDIER_STONED" &&
        p.reason === "NO_ADVANCE" &&
        p.soldierId === s.id &&
        s.status === "STONE" &&
        states[i - 1]?.board.soldiers.some(
          (old) => old.id === s.id && old.status === "ACTIVE",
        )
      ) {
        set(s.id, "expired")
        frame.expired = s.id
      }
    }
    // The first Cycle of a layer is a group portrait, before anyone acts.
    // Only use thresholds already reached, irrespective of what happens next.
    if (type === "CYCLE_STARTED" && cycleIndex !== undefined) {
      const left = MAX_ACTIVATION_CYCLES - cycleIndex
      if (
        (left === 3 || left === 1) &&
        !warned.has(left) &&
        [...marks.values()].includes(left)
      ) {
        frame.warning = left
        warned.add(left)
      }
    }
    frame.marks = marks
    return frame
  })
}

export function chanceCaption(
  frame: ChanceFrame,
  label: (id: string) => string,
) {
  if (frame.escape) return label(frame.escape) + " Advances on the last chance!"
  if (frame.expired)
    return label(frame.expired) + " · No Advance this Activation → STONE."
  if (!frame.warning) return
  const ids = [...frame.marks]
    .filter(([, v]) => v === frame.warning)
    .map(([id]) => id)
  const who = ids.length === 1 ? label(ids[0]!) : ids.length + " Soldiers"
  return (
    who +
    (frame.warning === 1
      ? " · Last chance to Advance!"
      : " · Three chances left to Advance.")
  )
}
