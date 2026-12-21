import { expect, it } from "vitest"
import type { ChroniclePublicEvent } from "@cowards/spec"
import { firstRecording } from "../../../learn/recording.js"
import { replayView } from "../../perspective.js"
import { cinematicStops } from "./cinematic.js"
import { advanceTrack, chanceCaption } from "./last-chance.js"
import { chanceArt } from "./chance-art.js"

const recording = firstRecording(undefined, "trained")
if (recording.status !== "ready") throw Error("Missing recording")
const {
  states,
  projection: { events },
} = recording
const track = advanceTrack(states, events)
const blue = "bottom-soldier-8",
  orange = "top-soldier-4"

it("shows only established danger, even if the rest of the Chronicle is missing", () => {
  expect(track[4]!.marks.get("bottom-soldier-4")).toBe(12)
  expect(track[9]!.marks.get("bottom-soldier-4")).toBe("advanced")
  expect(track[1174]!.warning).toBe(3)
  expect(track[1194]!.warning).toBe(1)
  expect([...track[1194]!.marks.values()]).toEqual([1, 1])
  expect(chanceCaption(track[1194]!, String)).toMatch(/2 Soldiers.*Last chance/)
  expect(track[1197]!.marks.get(blue)).toBe(0)
  expect(track[1197]!.marks.get(orange)).toBe(1)
  expect(track[1199]!.expired).toBe(blue)
  expect(track[1200]!.marks.has(blue)).toBe(false)
  expect(track[1206]!.expired).toBe(orange)
  expect(track[500]!.expired).toBeUndefined()
  expect(track[500]!.marks.has("top-soldier-6")).toBe(false)
  expect(track.at(-1)!.marks.size).toBe(0)
  expect(advanceTrack(states.slice(0, 1195), events.slice(0, 1195))).toEqual(
    track.slice(0, 1195),
  )
  expect(
    advanceTrack(states.slice(1194, 1196), events.slice(1194, 1196))[0]!.marks
      .size,
  ).toBe(0)
  for (const view of ["bottom", "top", "spectator"] as const) {
    const data = replayView(recording, view)
    expect(advanceTrack(data.states, data.projection.events)).toEqual(track)
  }
})

it("keeps each clock through blocks and displacement, and credits only the mover's first Advance", () => {
  const list: ChroniclePublicEvent[] = []
  function add(
    type: ChroniclePublicEvent["type"],
    soldierId: string,
    cycleIndex?: number,
  ) {
    list.push({
      sequence: list.length,
      type,
      context: {
        soldierId,
        activationId: soldierId + "-slot",
        ...(cycleIndex === undefined ? {} : { cycleIndex }),
      },
      payload: { soldierId, targetSoldierId: orange },
    })
  }
  for (const id of [blue, orange]) add("ACTIVATION_STARTED", id)
  for (let i = 0; i < 11; i++) {
    for (const id of [blue, orange]) {
      add("CYCLE_STARTED", id, i)
      add(
        i === 0 ? "PUSH_BLOCKED" : i === 1 ? "MOVE_BLOCKED" : "TURN_RESOLVED",
        id,
        i,
      )
      add("CYCLE_ENDED", id, i)
    }
  }
  add("CYCLE_STARTED", blue, 11)
  add("PUSH_RESOLVED", blue, 11)
  add("MOVE_ADVANCED", blue, 11)
  add("CYCLE_ENDED", blue, 11)
  add("ACTIVATION_ENDED", blue)
  const frames = advanceTrack(
    list.map(({ sequence }) => ({ sequence, board: states[0]!.board })),
    list,
  )
  expect(frames[4]!.marks.get(blue)).toBe(11)
  expect(frames[10]!.marks.get(blue)).toBe(10)
  expect(frames.filter((f) => f.warning).map((f) => f.warning)).toEqual([3, 1])
  expect(frames.at(-4)!.marks.get(orange)).toBe(1)
  expect(frames.at(-4)!.marks.get(blue)).toBe(1)
  expect(frames.at(-3)!.marks.get(orange)).toBe(1)
  expect(frames.at(-3)!.escape).toBe(blue)
  expect(frames.at(-2)!.marks.get(blue)).toBe("advanced")
  expect(frames.at(-1)!.marks.has(blue)).toBe(false)
})

it("preserves every board stop and adds only shared warnings", () => {
  const base = cinematicStops(states, events)
  const stops = cinematicStops(states, events, track)
  const known = new Set(base.map((s) => s.sequence))
  expect(
    stops.filter((s) => known.has(s.sequence)).map((s) => s.sequence),
  ).toEqual([...known])
  expect(
    stops
      .filter((s) => !known.has(s.sequence))
      .every((s) => track[s.index]!.warning),
  ).toBe(true)
  expect(stops.find((s) => s.sequence === 1194)!.ms).toBeGreaterThan(1000)
  expect(stops.find((s) => s.sequence === 1206)!.ms).toBeLessThan(
    stops.find((s) => s.sequence === 1199)!.ms,
  )
})

it("contains the pixel reactions and settles every costume on the recorded square", () => {
  for (const cels of Object.values(chanceArt)) {
    for (const { pixels } of cels)
      for (const [x, y, w, h] of pixels) {
        expect(x >= 0 && y >= 0 && x + w <= 24 && y + h <= 24).toBe(true)
      }
    expect(cels.at(-1)).toMatchObject({ dx: 0, dy: 0 })
  }
  expect(chanceArt.expired!.at(-1)).toMatchObject({ rows: 16, pixels: [] })
  expect(chanceArt.escape!.at(-1)).toEqual(chanceArt.advanced![0])
})

it("distinguishes early closure, voluntary STONE and subsequent confirmations", () => {
  const ended = events[1199]!
  const context = events[1197]!.context
  const blocked: ChroniclePublicEvent = {
    ...events[1197]!,
    type: "MOVE_BLOCKED",
    context: { ...context, cycleIndex: 0 },
    payload: { soldierId: blue, reason: "IMMEDIATE_REVERSAL" },
  }
  const list: ChroniclePublicEvent[] = [
    {
      ...blocked,
      type: "ACTIVATION_STARTED" as const,
      payload: { soldierId: blue },
    },
    blocked,
    { ...blocked, type: "CYCLE_ENDED" as const },
    ended,
    ended,
  ].map((event, sequence) => ({ ...event, sequence }))
  const positions = list.map(({ sequence }) => ({
    sequence,
    board: states[sequence < 3 ? 1198 : 1199]!.board,
  }))
  const early = advanceTrack(positions, list)
  expect(early[1]!.marks.get(blue)).toBe(0)
  expect(early[2]!.marks.get(blue)).toBe(0)
  expect(early[3]!.expired).toBe(blue)
  expect(early[4]!.expired).toBeUndefined()
  expect(early.every((f) => !f.warning)).toBe(true)
  list[3]!.payload = { soldierId: blue, reason: "TURN_TO_STONE" }
  const voluntary = advanceTrack(positions, list)
  expect(voluntary[3]!.marks.has(blue)).toBe(false)
  expect(voluntary.some((f) => f.expired)).toBe(false)
})

it("counts returns as attempts, keeps prior credit and sweeps both teams only once", () => {
  const id = "bottom-soldier-4"
  const moves = globalThis.structuredClone(events.slice(0, 10))
  moves[9] = {
    ...moves[9]!,
    payload: { soldierId: id, direction: "DOWN", advanceCredit: false },
  }
  const attempts = advanceTrack(states, moves)
  expect(attempts[9]!.marks.get(id)).toBe(11)
  expect(attempts[9]!.escape).toBeUndefined()
  const afterCredit = [...events.slice(0, 10), { ...moves[9]!, sequence: 10 }]
  expect(advanceTrack(states, afterCredit)[10]!.marks.get(id)).toBe("advanced")
  const batch = [blue, orange]
  const before = states[0]!
  const after = {
    ...before.board,
    soldiers: before.board.soldiers.map((s) =>
      batch.includes(s.id)
        ? { ...s, status: "FALLEN" as const, position: null }
        : s,
    ),
  }
  const frames = advanceTrack(
    [
      before,
      { ...before, sequence: 1, board: after },
      { ...before, sequence: 2, board: after },
    ],
    [
      events[0]!,
      ...batch.map((soldierId, i) => ({
        ...events[1]!,
        type: "SOLDIER_FELL" as const,
        sequence: i + 1,
        payload: { soldierId, reason: "NO_ADVANCE", batch },
      })),
    ],
  )
  expect(frames[0]!.sweep).toBeUndefined()
  expect(frames[1]!.sweep).toEqual(batch)
  expect(chanceCaption(frames[1]!, String)).toContain("COWARD!")
  expect(frames[2]!.sweep).toBeUndefined()
})
