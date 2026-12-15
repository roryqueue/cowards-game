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
