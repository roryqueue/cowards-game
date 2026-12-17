// Editable source for the isolated TypeScript guest. No host capabilities.
export const geometry = `// Absolute points use { x, y }. RIGHT increases x. UP decreases y.
function distance(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }
function opposite(d) { return { UP: "DOWN", DOWN: "UP", LEFT: "RIGHT", RIGHT: "LEFT" }[d] }
function step(p, d) {
  return { x: p.x + (d === "LEFT" ? -1 : d === "RIGHT" ? 1 : 0),
           y: p.y + (d === "UP" ? -1 : d === "DOWN" ? 1 : 0) }
}
function behind(s) { return step(s.position, opposite(s.facing)) }
function distanceToEdge(p, b) {
  return Math.min(p.x - b.minX, b.maxX - p.x, p.y - b.minY, b.maxY - p.y)
}
// In soldierBrain use const cellAt = cellsFor(input)
function cellsFor(input) {
  return function cellAt(dx, dy) {
    if (dx % 1 !== 0 || dy % 1 !== 0 || Math.abs(dx) > 2 || Math.abs(dy) > 2) return null
    return input.awarenessGrid.cells[12 + dy * 5 + dx]
  }
}`
