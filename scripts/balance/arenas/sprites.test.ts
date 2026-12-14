import { expect, it } from "vitest"
import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.js"
import { encode } from "./frames.mjs"
import { studySprites } from "./sprites.mjs"

it("indexes study sprites by the packed facing and reserves 4 for neutral STONE", () => {
  const sprites = studySprites()
  const soldiers = ["UP", "RIGHT", "DOWN", "LEFT", null].map((facing, i) => ({
    id: String(i),
    facing,
    status: facing ? "ACTIVE" : "STONE",
    position: { x: i, y: 2 },
  }))
  const board = {
    bounds: { minX: 0, minY: 0, maxX: 11, maxY: 11 },
    terrainStones: [],
    soldiers,
  }
  const [, pieces] = encode(board, { setup: board })
  expect(pieces).toEqual([120, 126, 132, 138, 144])
  for (const art of ["rook", "fox"] as const) {
    for (const side of ["Blue", "Orange"] as const) {
      const team = { side, art, name: side }
      const poses = sprites[side + art]
      expect(new Set(poses.map((p: unknown) => JSON.stringify(p))).size).toBe(5)
      for (const [i, facing] of (
        ["UP", "RIGHT", "DOWN", "LEFT"] as const
      ).entries()) {
        expect(poses[pieces[i] % 5]).toEqual(
          pixels(team, { facing, shock: false, stoneRows: 0 }),
        )
      }
      expect(poses[pieces[4] % 5]).toEqual(
        pixels(team, { facing: "UP", shock: false, stoneRows: 16 }),
      )
    }
    expect(sprites["Blue" + art][4]).toEqual(sprites["Orange" + art][4])
  }
})
