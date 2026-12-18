import { createHash } from "node:crypto"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
} from "./constants.js"
import type { ArenaVariant, Position } from "./types.js"

// Private local setup. Positions in Soldier ID order, Blue then Orange.
// The v1 domain fixes the 12x12 bounds, eight per side and UP/DOWN facings.
// Use only arrays of integers so Go can independently reproduce these bytes.
export function atlasGeometry(starts: Position[], stones: Position[]): string {
  const cell = ({ x, y }: Position) => {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      x > 11 ||
      y < 0 ||
      y > 11
    )
      throw new Error("Invalid Atlas square")
    return 12 * y + x
  }
  const cells = starts.map(cell),
    terrain = stones.map(cell)
  if (
    cells.length !== 16 ||
    starts.some(({ y }, i) => (i < 8 ? y < 6 : y >= 6)) ||
    new Set([...cells, ...terrain]).size !== 16 + terrain.length ||
    terrain.some((n, i) => i > 0 && terrain[i - 1]! >= n)
  )
    throw new Error("Invalid Atlas formation or terrain")
  return createHash("sha256")
    .update(JSON.stringify(["atlas-12-up-down-v1", cells, terrain]))
    .digest("hex")
}

export function validAtlasSetup(arena: ArenaVariant): boolean {
  if (arena.atlasStarts === undefined)
    return !arena.id.startsWith("arena:atlas-")
  const { minX, minY, maxX, maxY } = arena.initialBounds
  try {
    return (
      minX === 0 &&
      minY === 0 &&
      maxX === 11 &&
      maxY === 11 &&
      arena.id ===
        "arena:atlas-" +
          atlasGeometry(arena.atlasStarts, arena.terrainStones) +
          ":v1"
    )
  } catch {
    return false
  }
}
export function arenaStarts({ atlasStarts }: ArenaVariant) {
  return atlasStarts
    ? { bottom: atlasStarts.slice(0, 8), top: atlasStarts.slice(8) }
    : { bottom: BOTTOM_STARTING_POSITIONS, top: TOP_STARTING_POSITIONS }
}
