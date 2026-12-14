// On rows 5 and 6 the original Wide Flanks posts sealed the lateral
// connections at 3 ↔ 4 and 7 ↔ 8. Call only for an actor's own Advance.
export function laneChange(phase, x, y, toX) {
  if (phase !== 1 || (y !== 5 && y !== 6) || Math.abs(toX - x) !== 1)
    return null
  if (![3, 7].includes(Math.min(x, toX))) return null
  return toX === 4 || toX === 7 ? "center" : "flank"
}
