import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.ts"

// Indexed by the remainder of the packed square in frames.mjs.
// The fifth pose is fully frozen and has no facing.
export function studySprites() {
  const sprites = {}
  for (const side of ["Blue", "Orange"])
    for (const art of ["rook", "fox"])
      sprites[side + art] = ["UP", "RIGHT", "DOWN", "LEFT", null].map(
        (facing) =>
          pixels(
            { side, art },
            {
              facing: facing ?? "DOWN",
              shock: false,
              stoneRows: facing ? 0 : 16,
            },
          ),
      )
  return sprites
}
