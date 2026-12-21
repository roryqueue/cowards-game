import { reactionArt } from "../../../apps/web/app/matches/[matchId]/replay/reaction-art.ts"
import { sweepArt } from "../../../apps/web/app/matches/[matchId]/replay/sweep.ts"
import { chanceArt } from "../../../apps/web/app/matches/[matchId]/replay/chance-art.ts"
import { pixels } from "../../../apps/web/app/matches/[matchId]/replay/pixel-art.ts"
import { directions } from "./frames.mjs"

// Four ACTIVE poses followed by the same four facings in granite.
export const poses = (team) =>
  [0, 16].flatMap((stoneRows) =>
    directions.map((facing) =>
      pixels(team, { facing, shock: false, stoneRows }),
    ),
  )
export function studySprites() {
  const sprites = { chanceArt, sweepArt, reactionArt }
  for (const side of ["Blue", "Orange"])
    for (const art of ["rook", "fox"])
      sprites[side + art] = poses({ side, art })
  return sprites
}
