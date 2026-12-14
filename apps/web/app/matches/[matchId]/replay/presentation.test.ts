import { it, expect } from "vitest"
import { firstRecording } from "../../../learn/recording.js"
import { createReplayFixtureData } from "../../replay-fixture.js"
import { buildReplayBoardModel } from "./replay-board-model.js"
import {
  presentation,
  resolvePreset,
  canAnimate,
  effectDuration,
} from "./presentation.js"
import { pixels } from "./pixel-art.js"

const data = firstRecording()
if (data.status !== "ready") throw Error("missing recording")

it("keeps the team silhouette across a seat swap, with separate side colors", () => {
  const home = presentation(data.metadata, false, { bottom: "a", top: "b" })
  const away = presentation(data.metadata, false, { bottom: "b", top: "a" })
  expect(home.bottom.art).toBe(away.top.art)
  expect(home.top.art).toBe(away.bottom.art)
  expect(home.top.art).not.toBe(home.bottom.art)
  expect(pixels(home.bottom)).not.toEqual(pixels(away.top))
  const mask = (team: typeof home.bottom) =>
    pixels(team).map(({ x, y }) => [x, y])
  expect(mask(home.bottom)).toEqual(mask(away.top))
  expect(mask(home.bottom)).not.toEqual(mask(home.top))
  expect(resolvePreset("Arcade", home)).toBe("Arcade")
  expect(resolvePreset("Arcade", { ...home, environment: null })).toBe(
    "Classic",
  )
  expect(resolvePreset("missing", home)).toBe("Classic")
})
it("cuts across distant changes, reverse steps, scrubs and disabled motion", () => {
  const play = (from: number | null, to: number) =>
    canAnimate(data, from, to, "On", false, false)
  expect(play(null, 476)).toBe(false)
  expect(play(475, 476)).toBe(true)
  expect(play(471, 476)).toBe(true)
  expect(play(475, 478)).toBe(false)
  expect(play(478, 476)).toBe(false)
  expect(play(476, 476)).toBe(false)
  expect(canAnimate(data, 475, 476, "Off", false, false)).toBe(false)
  expect(canAnimate(data, 475, 476, "System", true, false)).toBe(false)
  expect(canAnimate(data, 475, 476, "On", true, false)).toBe(true)
  expect(canAnimate(data, 475, 476, "On", false, true)).toBe(false)
})
it("fits all simultaneous statues and falls in one frame at their recorded positions", () => {
  const pair = buildReplayBoardModel(data, 478, null)
  expect(
    pair.soldiers.filter((s) => s.motion === "backstab").map((s) => s.id),
  ).toEqual(["bottom-soldier-5", "top-soldier-4"])
  expect(effectDuration(pair)).toBeGreaterThan(0)
  const replay = createReplayFixtureData({ scenarioId: "contraction" })
  if (replay.status !== "ready") throw Error("missing fixture")
  const event = replay.timeline.find((e) => e.type === "CONTRACTION_RESOLVED")!
  const frame = buildReplayBoardModel(replay, event.sequence, null)
  expect(frame.bounds.minX).toBeGreaterThan(frame.bounds.previousMinX)
  for (const s of frame.soldiers) {
    if (s.motion === "fall") expect(s.position).toBeNull()
  }
  for (const p of [...frame.soldiers, ...frame.terrain]) {
    if (!p.position) continue
    expect(p.position.x).toBeGreaterThanOrEqual(frame.bounds.minX)
    expect(p.position.x).toBeLessThanOrEqual(frame.bounds.maxX)
    expect(p.position.y).toBeGreaterThanOrEqual(frame.bounds.minY)
    expect(p.position.y).toBeLessThanOrEqual(frame.bounds.maxY)
  }
})
it("follows the public practice opponent across seats", () => {
  const look = presentation(
    {
      ...data.metadata,
      bottomPlayerId: "player:opponent:corner-lurker",
      topPlayerId: "player:workshop-local",
    },
    false,
  )
  expect(look.bottom).toMatchObject({
    name: "Corner Lurker",
    art: "fox",
    side: "Blue",
  })
  expect(look.top.art).toBe("rook")
})
