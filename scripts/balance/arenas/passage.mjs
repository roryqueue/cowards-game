// Count connections between the two middle rows. ACTIVE Soldiers can move
// away. Terrain and STONE cannot, and contraction never adds a new file.
export function openFiles(board) {
  const blocked = new Set()
  for (const p of board.terrainStones) {
    if (p.y === 5 || p.y === 6) blocked.add(p.x)
  }
  for (const s of board.soldiers) {
    if (s.status === "STONE" && [5, 6].includes(s.position?.y))
      blocked.add(s.position.x)
  }
  const files = []
  for (let x = board.bounds.minX; x <= board.bounds.maxX; x++)
    if (!blocked.has(x)) files.push(x)
  return files
}

// Count a Soldier's own first forward Advance across the seam. Reaching
// the far bank is a separate test, one row farther into the opposing half.
export function passage(replay) {
  const crossed = new Map(),
    through = new Set(),
    changes = []
  let files = openFiles(replay.states[0].board)
  let sealedAt = null
  for (const { type, sequence, context, payload } of replay.projection.events) {
    const board = replay.states[sequence].board
    if (type === "SOLDIER_STONED" || type === "CONTRACTION_RESOLVED") {
      const next = openFiles(board)
      if (next.length !== files.length) {
        changes.push([sequence, next.length])
        if (!next.length) sealedAt = sequence
        files = next
      }
    }
    if (type !== "MOVE_ADVANCED") continue
    const id = payload.soldierId
    const blue = id.startsWith("bottom")
    if (payload.direction !== (blue ? "UP" : "DOWN")) continue
    const { x, y } = board.soldiers.find((s) => s.id === id).position
    if (y === (blue ? 5 : 6) && !crossed.has(id))
      crossed.set(id, { sequence, x, phase: context.phaseNumber, blue })
    if (y === (blue ? 4 : 7)) through.add(id)
  }
  return { crossed, through, changes, sealedAt }
}
