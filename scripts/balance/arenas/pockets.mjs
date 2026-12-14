// A recess is accessible from one side and never adds a crossing column.
// Keep a displaced target distinct from a Soldier advancing by choice.
export function pocketEntries(replay) {
  const entries = []
  for (const { type, sequence, payload } of replay.projection.events) {
    const pushed = type === "PUSH_RESOLVED"
    if (!pushed && type !== "MOVE_ADVANCED") continue
    const id = pushed ? payload.targetSoldierId : payload.soldierId
    const { position: p } = replay.states[sequence].board.soldiers.find(
      (s) => s.id === id,
    )
    if (p && ((p.x === 3 && p.y === 5) || (p.x === 8 && p.y === 6)))
      entries.push({ sequence, pushed, id })
  }
  return entries
}
