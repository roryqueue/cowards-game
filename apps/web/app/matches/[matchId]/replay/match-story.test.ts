import { caption, exchanges } from "./exchanges.js"
import { expect, it } from "vitest"
import { firstRecording } from "../../../learn/recording.js"
import { matchStory } from "./match-story.js"
const data = firstRecording()
if (data.status !== "ready") throw Error("sample missing")
it("counts changes once, attributes Push to the mover and Backstab to the victim", () => {
  const story = matchStory(data)!
  expect(story.active).toEqual({ Blue: 4, Orange: 0 })
  expect(story.events.Pushes).toHaveLength(2)
  expect(story.events.Pushes[0]).toMatchObject({ index: 476, side: "Blue" })
  expect(story.events.Backstabs[0]).toMatchObject({ index: 159, side: "Blue" })
  expect(story.events.STONE).toHaveLength(7)
  expect(story.events.Falls).toHaveLength(5)
  expect(story.clips.map((c) => c.end)).toContain(478)
  expect(story.visible.has(8)).toBe(false)
})
it("keeps draws, missing results and quiet Matches distinct", () => {
  const start = data.states[0]!
  const quiet = {
    ...data,
    timeline: data.timeline.slice(0, 2),
    states: [
      start,
      { ...start, sequence: 1, outcome: { type: "DRAW" as const } },
    ],
  }
  expect(matchStory(quiet)).toMatchObject({
    result: "Draw",
    suggestion: expect.stringContaining("No successful"),
  })
  expect(
    matchStory({ ...quiet, states: [start, { ...start, sequence: 1 }] }),
  ).toBeNull()
  expect(matchStory({ ...quiet, mode: "owner" })).toBeNull()
})
it("keeps the Push, Advance and both Backstabs together, then reveals the result last", () => {
  const { clips, events } = matchStory(data)!
  const clip = clips.find((c) => c.start === 476)!
  expect(clip.beats.slice(-4).map((b) => b.index)).toEqual([475, 476, 477, 478])
  expect(events.Backstabs.filter((e) => e.index === 478)).toHaveLength(2)
  expect(clips.at(-1)?.end).toBe(1057)
  const ms = clips.flatMap((c) => c.beats).reduce((n, b) => n + b.ms, 0)
  expect(ms).toBeGreaterThan(30000)
  expect(ms).toBeLessThanOrEqual(60000)
})

it("doesn't use private entries or name the result of an upcoming exchange", () => {
  const mixed = {
    ...data,
    timeline: data.timeline.map((e, i) =>
      i === 7
        ? { ...e, privacy: "owner" as const, payload: { reason: "SECRET" } }
        : e,
    ),
  }
  expect(matchStory(mixed)?.clips).toEqual(matchStory(data)?.clips)
  expect(caption(mixed, 7)).not.toContain("SECRET")
  expect(caption(data, 476, true)).not.toMatch(/push|stone|backstab/i)
  expect(caption(data, 478)).toContain("Blue 5 and Orange 4")
  expect(caption(data, 478)).toContain("together")
})
it("prioritizes an ACTIVE reversal and keeps blocked cleanup on the same Activation", () => {
  const start = data.states[0]!
  const board = (blue: number, orange: number) => ({
    ...start.board,
    soldiers: start.board.soldiers
      .filter((s) => s.ownerPlayerId === data.metadata.bottomPlayerId)
      .slice(0, blue)
      .concat(
        start.board.soldiers
          .filter((s) => s.ownerPlayerId === data.metadata.topPlayerId)
          .slice(0, orange),
      ),
  })
  const event = data.timeline[9]!
  const recording = {
    ...data,
    states: [
      start,
      start,
      start,
      { ...start, board: board(3, 2) },
      { ...start, board: board(1, 2) },
      start,
    ],
    timeline: [
      data.timeline[0]!,
      { ...event, type: "MOVE_BLOCKED" as const },
      {
        ...event,
        type: "SOLDIER_STONED" as const,
        payload: { soldierId: event.context.soldierId!, reason: "NO_ADVANCE" },
      },
      ...[3, 4].map(() => ({
        ...event,
        type: "CONTRACTION_RESOLVED" as const,
      })),
      data.timeline.at(-1)!,
    ],
  }
  const { clips } = exchanges(recording, new Set([1, 2, 3, 4, 5]))
  expect(clips[0]).toMatchObject({ start: 1, end: 2 })
  expect(clips.map((c) => c.start)).toContain(4)
  expect(caption(recording, 4)).toContain("Orange takes the ACTIVE lead")
})

it("replays the edge Push and the friendly setup separately in trained Reckless highlights", () => {
  const trained = firstRecording(undefined, "trained")
  if (trained.status !== "ready") throw Error(trained.message)
  const { clips } = matchStory(trained)!
  expect(clips.map((c) => c.start)).toEqual(expect.arrayContaining([498, 938]))
  expect(caption(trained, 938)).toContain(
    "Orange 7 pushes Blue 5 off the board",
  )
  expect(caption(trained, 968)).toContain("holds position")
  const ms = clips.flatMap((c) => c.beats).reduce((n, b) => n + b.ms, 0)
  expect(ms).toBeLessThanOrEqual(60000)
})
