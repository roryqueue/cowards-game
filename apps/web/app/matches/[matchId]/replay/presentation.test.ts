import type { Direction } from "@cowards/spec"
import { soldierFrame } from "./petrification.js"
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
import { pixels, spriteKey } from "./pixel-art.js"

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

it("keeps four distinct poses per costume through every row of petrification", () => {
  const statues = new Map<string, ReturnType<typeof pixels>>()
  for (const seats of [
    { bottom: "a", top: "b" },
    { bottom: "b", top: "a" },
  ]) {
    const look = presentation(data.metadata, false, seats)
    for (const team of [look.bottom, look.top]) {
      const draw = (facing: Direction, stoneRows = 0, shock = false) =>
        pixels(team, { facing, shock, stoneRows })
      const directions = ["UP", "RIGHT", "DOWN", "LEFT"] as const
      expect(draw("DOWN")).toEqual(pixels(team))
      expect(new Set(directions.map((d) => JSON.stringify(draw(d)))).size).toBe(
        4,
      )
      for (const d of directions) {
        const frozen = draw(d, 16)
        const key = spriteKey(team, { facing: d, stoneRows: 16, shock: false })
        if (statues.has(key)) expect(statues.get(key)).toEqual(frozen)
        statues.set(key, frozen)
        expect(draw(d, 16, true)).toEqual(frozen)
        const live = draw(d)
        for (let rows = 1; rows < 16; rows++) {
          expect(draw(d, rows)).toEqual([
            ...live.filter((p) => p.y < 16 - rows),
            ...frozen.filter((p) => p.y >= 16 - rows),
          ])
        }
        for (const shock of [true, false]) {
          const sprite = draw(d, 0, shock)
          expect(
            sprite.every(({ x, y }) => x >= 0 && x < 16 && y >= 0 && y < 16),
          ).toBe(true)
          expect(sprite).toHaveLength(
            new Set(sprite.map((p) => p.x + 16 * p.y)).size,
          )
        }
      }
      for (const rows of [0, 16])
        expect(draw("LEFT", rows)).toEqual(
          draw("RIGHT", rows).map((p) => ({ ...p, x: 15 - p.x })),
        )
    }
  }
  expect(statues.size).toBe(8)
  expect(
    new Set([...statues.values()].map((s) => JSON.stringify(s))).size,
  ).toBe(8)
})

it("strikes simultaneous victims from their previous facing and freezes them once", () => {
  const pair = buildReplayBoardModel(data, 478, null)
  expect(effectDuration(pair, "Arcade")).toBe(760)
  expect(effectDuration(pair, "Classic")).toBe(460)
  const victims = pair.soldiers.filter((s) => s.motion === "backstab")
  expect(victims).toHaveLength(2)
  for (const victim of victims) {
    expect(soldierFrame({ ...victim, facing: null }, 0.2).pose).toEqual({
      facing: victim.previousFacing,
      shock: true,
      stoneRows: 0,
    })
    expect(soldierFrame(victim, 0.56).pose.stoneRows).toBe(8)
    expect(soldierFrame(victim, 1)).toMatchObject({
      pose: { facing: victim.previousFacing, stoneRows: 16, shock: false },
      jump: 0,
      land: 0,
    })
  }
  const next = buildReplayBoardModel(data, 479, null)
  expect(
    next.soldiers.some((s) => s.motion === "backstab" || s.motion === "stone"),
  ).toBe(false)
  for (const v of victims) {
    const still = next.soldiers.find((s) => s.id === v.id)!
    expect(soldierFrame(still, 0).pose).toEqual(soldierFrame(v, 1).pose)
  }
})

it("petrifies without a strike on a recorded no-Advance change", () => {
  const trained = firstRecording(undefined, "trained")
  if (trained.status !== "ready") throw Error("missing trained recording")
  const model = buildReplayBoardModel(trained, 1199, null)
  const soldier = model.soldiers.find((s) => s.motion === "stone")!
  expect(effectDuration(model, "Arcade")).toBe(620)
  const rows = Array.from({ length: 101 }, (_, i) => {
    const frame = soldierFrame(soldier, i / 100)
    expect(frame.strike).toBe(1)
    expect(frame.pose.shock).toBe(false)
    expect(frame.pose.facing).toBe("UP")
    return frame.pose.stoneRows
  })
  expect([...new Set(rows)]).toEqual(Array.from({ length: 17 }, (_, i) => i))
  expect(rows).toEqual(rows.slice().sort((a, b) => a - b))
})

it("keeps custom frames distinct through turns, seat changes and STONE", () => {
  const view = (x: number) =>
    Array.from({ length: 16 }, (_, i) =>
      i === 0 ? ".".repeat(x) + "0" + ".".repeat(15 - x) : "...tttttttttt...",
    )
  const custom = {
    id: "ea6a40a9-0402-4c77-9536-ed7b6d263bf7",
    set: {
      name: "Flag",
      palette: ["#ABCDEF"],
      front: view(3),
      back: view(7),
      right: view(13),
    },
  }
  const look = presentation(data.metadata, false, null, {
    bottom: custom,
    top: custom,
  })
  const down = { facing: "DOWN" as const, shock: false, stoneRows: 0 }
  const front = pixels(look.bottom)
  expect(front[0]).toEqual({ x: 3, y: 0, fill: "#ABCDEF" })
  expect(front[1]?.fill).toBe("#249cff")
  expect(pixels(look.top)[1]?.fill).toBe("#ff8538")
  expect(spriteKey(look.top, down)).not.toBe(spriteKey(look.bottom, down))
  expect(pixels(look.bottom, { ...down, shock: true })).not.toEqual(front)
  for (const [facing, x] of [
    ["UP", 7],
    ["RIGHT", 13],
    ["LEFT", 2],
  ] as const) {
    const stone = pixels(look.bottom, { ...down, facing, stoneRows: 16 })
    expect(stone[0]?.x).toBe(x)
    expect(
      stone.every(
        (p) =>
          p.x >= 0 &&
          p.x < 16 &&
          p.y >= 0 &&
          p.y < 16 &&
          p.fill !== "#249cff" &&
          p.fill !== "#ABCDEF",
      ),
    ).toBe(true)
    expect(stone).toEqual(pixels(look.top, { ...down, facing, stoneRows: 16 }))
  }
})
