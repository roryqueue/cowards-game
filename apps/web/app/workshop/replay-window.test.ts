import { expect, it } from "vitest"
import { createReplayFixtureData } from "../matches/replay-fixture.js"
import { replayWindow } from "./replay-window.js"

it("pages only public replay events with exact reconstructed positions", () => {
  const data = createReplayFixtureData()
  if (data.status !== "ready") throw Error("missing fixture")
  expect(replayWindow({ ...data, mode: "owner" }, 0)).toBeNull()
  expect(replayWindow(data, -1)).toBeNull()
  const seen = new Set<number>()
  let sequence: number | null = 0
  while (sequence !== null) {
    const page: NonNullable<ReturnType<typeof replayWindow>> = replayWindow(
      data,
      sequence,
    )!
    expect(page.events[0]?.sequence).toBe(sequence)
    expect(page.events.length).toBeLessThanOrEqual(24)
    expect(JSON.stringify(page)).not.toMatch(
      /source|memory|objective|awareness|ownerPrivate|payload/i,
    )
    const index = data.timeline.findIndex((t) => t.sequence === sequence)
    expect(page.after).toEqual(data.states[index]?.board)
    expect(page.before).toEqual(data.states[index - 1]?.board ?? null)
    for (const e of page.events) {
      expect(seen.has(e.sequence)).toBe(false)
      seen.add(e.sequence)
      expect(
        data.timeline.find((t) => t.sequence === e.sequence)?.privacy,
      ).toBe("public")
    }
    sequence = page.nextSequence
  }
  const privateEntry = data.timeline.find((t) => t.privacy === "owner")
  expect(privateEntry).toBeDefined()
  expect(replayWindow(data, privateEntry!.sequence)).toBeNull()
  expect(seen.has(data.timeline.at(-1)!.sequence)).toBe(true)
})
