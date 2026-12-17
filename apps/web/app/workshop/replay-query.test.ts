import { expect, it } from "vitest"
import { ReplayQuery, ReplayPage } from "@cowards/spec"
import { firstRecording } from "../learn/recording.js"
import { queryReplay } from "./replay-query.js"

it("paginates each failed MOVE exactly once using resolution and the affected Soldier", () => {
  const data = firstRecording()
  if (data.status !== "ready") throw Error()
  const args = {
    matchId: data.metadata.matchId,
    action: "MOVE",
    outcome: "failed",
    limit: 4,
    offset: 0,
  } as const
  const all: number[] = []
  let offset: number | null = 0
  while (offset !== null) {
    const page = ReplayPage.parse(queryReplay(data, { ...args, offset }))
    expect(page.total).toBe(19)
    all.push(...page.events.map((e) => e.sequence))
    offset = page.nextOffset
    expect(all.length).toBeLessThanOrEqual(19)
  }
  expect(all).toEqual([
    114, 125, 138, 294, 366, 396, 426, 456, 466, 490, 510, 528, 546, 564, 617,
    684, 1031, 1037, 1055,
  ])
  expect(
    queryReplay(data, {
      ...args,
      soldier: "top-soldier-5",
      team: "Orange",
      outcome: "blocked",
    }).total,
  ).toBe(9)
  expect(
    queryReplay(data, { ...args, team: "Blue", eventType: "PUSH_BLOCKED" })
      .events[0]?.sequence,
  ).toBe(684)
  expect(queryReplay(data, { ...args, outcome: "walked_off" }).total).toBe(5)
  expect(() => queryReplay({ ...data, mode: "owner" }, args)).toThrow()
  for (const bad of [
    { limit: 25 },
    { phase: 0 },
    { cycle: 13 },
    { offset: -1 },
    { eventType: "AWARENESS_GRID_OBSERVED" },
    { objectivePayload: true },
  ]) {
    expect(ReplayQuery.safeParse({ ...args, ...bad }).success).toBe(false)
  }
})
it("links to the last public frame before contraction and the exact blocked Push", () => {
  const data = firstRecording(undefined, "trained")
  if (data.status !== "ready") throw Error()
  const args = { matchId: data.metadata.matchId, offset: 0, limit: 12 }
  const page = queryReplay(data, { ...args, eventType: "CONTRACTION_RESOLVED" })
  expect(page.events).toMatchObject([
    { sequence: 1076, before: 1075, phase: 1 },
  ])
  expect(data.states[1075]?.board.bounds.minX).toBe(0)
  expect(data.states[1076]?.board.bounds.minX).toBe(1)
  expect(
    queryReplay(data, {
      ...args,
      team: "Blue",
      soldier: "bottom-soldier-5",
      phase: 1,
      round: 4,
      activation: 7,
      cycle: 1,
      action: "MOVE",
      outcome: "blocked",
    }).events,
  ).toMatchObject([{ sequence: 733, eventType: "PUSH_BLOCKED" }])
})
