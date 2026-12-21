import { expect, it } from "vitest"
import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.js"
import { game } from "./frames.mjs"
import { studySprites } from "./sprites.mjs"

it("preserves packed frames and the last facing of every statue, even after it falls", () => {
  const directions = ["UP", "RIGHT", "DOWN", "LEFT"] as const
  const soldiers = directions.map((facing, i) => ({
    id: String(i),
    facing,
    status: "ACTIVE",
    position: { x: i, y: 2 },
  }))
  const setup = {
    bounds: { minX: 0, minY: 0, maxX: 11, maxY: 11 },
    terrainStones: [],
    soldiers,
  }
  const { frames, stonePoses } = game(
    { setup, slot: {}, match: {} },
    {
      projection: {
        events: ["MATCH_STARTED", "SOLDIER_STONED", "MATCH_ENDED"].map(
          (type, sequence) => ({
            type,
            sequence,
            context: {},
            payload: { soldierId: "0", reason: "BACKSTAB" },
          }),
        ),
      },
      states: ["ACTIVE", "STONE", "FALLEN"].map((status) => ({
        board: {
          ...setup,
          soldiers: soldiers.toReversed().map((s) => ({
            ...s,
            status,
            position: status === "FALLEN" ? null : s.position,
          })),
        },
      })),
    },
  )
  expect(frames[0][6]).toEqual([120, 126, 132, 138])
  expect(frames[1][6]).toEqual([124, 129, 134, 139])
  expect(frames[2][6]).toEqual([-1, -1, -1, -1])
  expect(stonePoses).toEqual([4, 5, 6, 7])
  const sprites = studySprites()
  for (const art of ["rook", "fox"] as const) {
    for (const side of ["Blue", "Orange"] as const) {
      const team = { side, art, name: side }
      const poses = sprites[side + art]
      for (const [i, facing] of directions.entries()) {
        expect(poses[frames[0][6][i] % 5]).toEqual(
          pixels(team, { facing, shock: false, stoneRows: 0 }),
        )
        expect(poses[stonePoses[i]]).toEqual(
          pixels(team, { facing, shock: false, stoneRows: 16 }),
        )
      }
    }
    expect(sprites["Blue" + art].slice(4)).toEqual(
      sprites["Orange" + art].slice(4),
    )
  }
})

it("packs the actual Backstab before its confirmation and preserves the sparse original sequences", () => {
  const soldier = {
    id: "bottom-soldier-1",
    facing: "UP",
    status: "ACTIVE",
    position: { x: 4, y: 4 },
  }
  const setup = {
    bounds: { minX: 0, minY: 0, maxX: 11, maxY: 11 },
    terrainStones: [],
    soldiers: [soldier],
  }
  const events = [
    "MATCH_STARTED",
    "PUSH_BLOCKED",
    "BACKSTAB_RESOLVED",
    "SOLDIER_STONED",
    "MATCH_ENDED",
  ].map((type, i) => ({
    type,
    sequence: i * 3,
    context: {},
    payload: { type: "DRAW", soldierId: soldier.id, reason: "BACKSTAB" },
  }))
  const states = events.map(({ sequence }) => ({
    sequence,
    board: {
      ...setup,
      soldiers: [{ ...soldier, status: sequence < 6 ? "ACTIVE" : "STONE" }],
    },
  }))
  const view = game(
    { setup, match: {}, slot: {} },
    { states, projection: { events } },
  )
  expect(view.frames.map((f: number[]) => f[0])).toEqual([0, 3, 9, 12])
  expect(view.extra[0][0]).toBe(6)
  expect(view.extra[0][6]).toEqual(view.frames[2][6])
  expect(Object.keys(view.holds)).toEqual(["0", "6", "12"])
  expect(view.frames.at(-1)[1]).toBe("Draw")
})

it("packs public last chances separately from the immutable resolution frames", async () => {
  const { firstRecording } =
    await import("../../../apps/web/app/learn/recording.js")
  const replay = firstRecording(undefined, "trained")
  if (replay.status !== "ready") throw Error("No recording")
  const board = replay.states[0]!.board
  const setup = { ...board, soldiers: board.soldiers.toReversed() }
  const index = setup.soldiers.findIndex((s) => s.id === "bottom-soldier-8")
  const packed = game({ setup, slot: {}, match: {} }, replay)
  expect(packed.beats[1194]).toEqual([
    "2 Soldiers · Last chance to Advance!",
    1,
  ])
  expect(packed.holds[1194]).toBeGreaterThan(0)
  expect(packed.frames.some(([n]: number[]) => n === 1194)).toBe(false)
  expect(packed.chances[1197][index]).toBe(0)
  expect(packed.chances[1199][index]).toBe("expired")
  expect(packed.chances[1200][index]).toBeUndefined()
  expect(packed.beats[500]).toBeUndefined()
  expect(JSON.stringify(packed)).not.toMatch(
    /memory|objective|private|source|awareness/i,
  )
})

it("packs reaction actors by opening index and keeps confirmations quiet", async () => {
  const { firstRecording } =
    await import("../../../apps/web/app/learn/recording.js")
  const replay = firstRecording(undefined, "trained")
  if (replay.status !== "ready") throw Error("No recording")
  const board = replay.states[0]!.board
  const setup = { ...board, soldiers: board.soldiers.toReversed() }
  const index = (id: string) => setup.soldiers.findIndex((s) => s.id === id)
  const packed = game({ setup, slot: {}, match: {} }, replay)
  expect(packed.reactions[938].actors).toEqual([
    ["edge", index("bottom-soldier-5"), 1],
    ["shove", index("top-soldier-7"), 1],
  ])
  expect(packed.reactions[500].kind).toBe("backstab")
  for (const n of [498, 501, 939, 1199])
    expect(packed.reactions[n]).toBeUndefined()
  expect(JSON.stringify(packed.reactions)).not.toMatch(
    /soldier|memory|objective|private/i,
  )
})
