import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.ts"
import { directions } from "./frames.mjs"

// Four ACTIVE poses followed by the same four facings in granite.
export function studySprites() {
  const sprites = {}
  for (const side of ["Blue", "Orange"])
    for (const art of ["rook", "fox"])
      sprites[side + art] = [0, 16].flatMap((stoneRows) =>
        directions.map((facing) =>
          pixels({ side, art }, { facing, shock: false, stoneRows }),
        ),
      )
  return sprites
}
