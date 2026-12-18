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

it("limits scouting to aggregate public evidence and accounts for ACTIVE losses", async () => {
  const { scouting } = await import("./replay-window.js")
  const data = createReplayFixtureData()
  if (data.status !== "ready") throw Error("missing fixture")
  expect(scouting({ ...data, mode: "owner" })).toBeNull()
  const scout = scouting(data)!
  expect(JSON.stringify(scout)).not.toMatch(
    /source|memory|objective|awareness|ownerPrivate|payload/i,
  )
  for (const phase of scout.phases) {
    expect(
      data.timeline.some(
        (e) => e.sequence === phase.sequence && e.privacy === "public",
      ),
    ).toBe(true)
    for (const side of ["Blue", "Orange"] as const)
      expect(phase.center[side]).toBeLessThanOrEqual(phase.active[side])
  }
  const page = replayWindow(data, 0)!
  for (const side of ["Blue", "Orange"] as const) {
    expect(
      Object.values(scout.sides[side].losses).reduce((a, b) => a + b, 0) +
        page.finalActive[side],
    ).toBe(8)
  }
})

it("recovers only public positions and pages inclusive event ranges without gaps or duplication", () => {
  const data = createReplayFixtureData()
  if (data.status !== "ready") throw Error("missing fixture")
  const gap = data.timeline.find((e) => e.privacy === "owner")!.sequence
  const publicIds = data.timeline
    .filter((e) => e.privacy === "public")
    .map((e) => e.sequence)
  const expected = publicIds.filter((n) => n >= gap)
  const through = expected.at(-2)!
  let sequence: number | null = gap
  const seen: number[] = []
  while (sequence !== null) {
    const page: NonNullable<ReturnType<typeof replayWindow>> = replayWindow(
      data,
      sequence,
      "top",
      { recover: true, through },
    )!
    expect(page.navigation.requested).toBe(sequence)
    expect(page.navigation.previous).toBe(
      publicIds[publicIds.indexOf(page.sequence) - 1],
    )
    expect(page.navigation.following).toBe(
      publicIds[publicIds.indexOf(page.sequence) + 1],
    )
    expect(page.events[0]?.sequence).toBe(page.sequence)
    expect(JSON.stringify(page)).not.toMatch(
      /source|memory|objective|awareness|ownerPrivate|payload/i,
    )
    seen.push(...page.events.map((e) => e.sequence))
    sequence = page.nextSequence
  }
  expect(seen).toEqual(expected.slice(0, -1))
  expect(
    replayWindow(data, gap, "bottom", { recover: true, through: gap }),
  ).toBeNull()
  expect(
    replayWindow(data, 999999, "spectator", { recover: true })?.sequence,
  ).toBe(publicIds.at(-1))
  expect(replayWindow(data, 999999)).toBeNull()
})
