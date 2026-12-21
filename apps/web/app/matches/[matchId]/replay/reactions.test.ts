import { expect, it } from "vitest"
import { firstRecording } from "../../../learn/recording.js"
import { replayView } from "../../perspective.js"
import { reactionFor } from "./reactions.js"
import { reactionArt } from "./reaction-art.js"

function recording(version: "original" | "trained") {
  const data = firstRecording(undefined, version)
  if (data.status !== "ready") throw Error(data.message)
  return data
}

it("uses the actual direction of a Push and never repeats the fall", () => {
  const data = recording("trained")
  for (const view of ["spectator", "bottom", "top"] as const) {
    const { states, timeline } = replayView(data, view)
    const at = (i: number) =>
      reactionFor(
        states[i - 1]?.board,
        states[i]!.board,
        timeline[i]!,
        states[0]!.board.bounds,
      )
    const direction = view === "top" ? 3 : 1
    expect(at(938)).toMatchObject({
      kind: "edge",
      actors: [
        { id: "bottom-soldier-5", role: "edge", direction },
        { id: "top-soldier-7", role: "shove", direction },
      ],
    })
    for (const i of [498, 939, 940, 1199]) expect(at(i)).toBeUndefined()
    expect(at(500)?.kind).toBe("backstab")
    expect(at(501)).toBeUndefined()
  }
})

it("shares one cue across opposite simultaneous Backstabs", () => {
  const { states, timeline } = recording("original")
  const reaction = reactionFor(
    states[477]!.board,
    states[478]!.board,
    timeline[478]!,
    states[0]!.board.bounds,
  )
  expect(reaction?.actors.map((a) => a.id)).toEqual([
    "bottom-soldier-5",
    "top-soldier-4",
  ])
  const [first, second] = reaction!.actors
  expect(first!.direction).toBe((second!.direction + 2) % 4)
})

it("requires both a voluntary Action and a fresh statue, never a confirmation or cleanup", () => {
  const before = recording("trained").states[937]!.board
  const after = globalThis.structuredClone(before)
  const s = after.soldiers.find((s) => s.id === "bottom-soldier-5")!
  s.status = "STONE"
  const event = {
    type: "SOLDIER_STONED",
    payload: { soldierId: s.id, reason: "TURN_TO_STONE" },
  }
  expect(reactionFor(before, after, event, before.bounds)).toMatchObject({
    kind: "voluntary",
    actors: [{ id: s.id, role: "voluntary", direction: 3 }],
  })
  expect(reactionFor(after, after, event, before.bounds)).toBeUndefined()
  expect(reactionFor(before, before, event, before.bounds)).toBeUndefined()
  for (const reason of ["NO_ADVANCE", "BACKSTAB"]) {
    event.payload.reason = reason
    expect(reactionFor(before, after, event, before.bounds)).toBeUndefined()
  }
})

it("keeps the artwork inside each texture and ends with the right silhouette", () => {
  for (const [role, directions] of Object.entries(reactionArt.cels)) {
    for (const cels of directions) {
      expect(cels).toHaveLength(12)
      expect(cels.at(-1)).toMatchObject({
        scale: role === "edge" ? 0 : 1,
        rows: role === "backstab" || role === "voluntary" ? 16 : 0,
      })
      for (const { pixels } of cels)
        expect(
          pixels.every(
            ([x, y, w, h]) =>
              x >= -20 && y >= -20 && x + w <= 20 && y + h <= 20,
          ),
        ).toBe(true)
    }
  }
  for (const { width, pixels } of Object.values(reactionArt.signs))
    expect(
      pixels.every(
        ([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= width && y + h <= 12,
      ),
    ).toBe(true)
})
