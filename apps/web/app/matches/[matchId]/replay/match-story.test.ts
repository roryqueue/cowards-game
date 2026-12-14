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
  expect(story.highlights).toEqual([9, 159, 294, 476, 1057])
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
