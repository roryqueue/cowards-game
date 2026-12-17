import { expect, it } from "vitest"
import { geometry } from "./geometry.js"
import { halfTurn } from "./perspective.js"
it("keeps origin, edge, shadows, terrain and off-window queries distinct on both sides", () => {
  // Only the checked-in snippet, never submitted source.
  const { distance, opposite, step, behind, distanceToEdge, cellsFor } =
    Function(
      geometry +
        ";return {distance,opposite,step,behind,distanceToEdge,cellsFor}",
    )()
  const bounds = { minX: 2, maxX: 9, minY: 2, maxY: 9 }
  const h = halfTurn(bounds)
  const p = { x: 2, y: 6 }
  for (const [position, facing] of [
    [p, "UP"],
    [h.point(p), "DOWN"],
  ] as const) {
    expect(distanceToEdge(position, bounds)).toBe(0)
    expect(distanceToEdge({ x: 5, y: 4 }, bounds)).toBe(2)
    expect(distance(position, step(position, "RIGHT"))).toBe(1)
    expect(behind({ position, facing })).toEqual(
      step(position, opposite(facing)),
    )
    const cells = Array.from({ length: 25 }, (_, i) => ({
      contents:
        i === 2
          ? "UNKNOWN"
          : i === 7
            ? "TERRAIN_STONE"
            : i === 12
              ? "FRIENDLY_ACTIVE"
              : "WALL",
    }))
    const sign = facing === "UP" ? 1 : -1
    const cellAt = cellsFor({
      awarenessGrid: { cells: sign === 1 ? cells : cells.reverse() },
    })
    expect(cellAt(0, 0).contents).toBe("FRIENDLY_ACTIVE")
    expect(cellAt(0, -sign * 2).contents).toBe("UNKNOWN")
    expect(cellAt(0, -sign).contents).toBe("TERRAIN_STONE")
    expect(cellAt(1, 0).contents).toBe("WALL")
    expect(cellAt(3, 0)).toBeNull()
    expect(cellAt(0, 0.5)).toBeNull()
  }
})
