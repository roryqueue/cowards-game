// Editable Strategy source. Baked into each revision at authoring time.
// No host calls, imports, or changes to the SoldierBrain ABI.
export const soldierTrainingSource = `// Soldier training v2.2.1. Return trainedStep(input, weights) from soldierBrain.
function trainedStep(input, weights = {}) {
  const { self, awarenessGrid, objective, soldierMemory } = input
  const { x, y } = self.position
  const { pressure = 3, push = 8, edge = 6, guard = 5, forward = 1,
    ally = -6, allyFall = -100, blind = -6, wait = 0 } = weights
  const directions = [
    ["UP", 0, -1, "DOWN"], ["RIGHT", 1, 0, "LEFT"],
    ["DOWN", 0, 1, "UP"], ["LEFT", -1, 0, "RIGHT"]
  ]
  const cells = awarenessGrid.cells
  const at = (dx, dy) => cells.find(c => c.dx === dx && c.dy === dy)
  const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")
  const walls = cells.filter(c => c.contents === "WALL")
  const nearEdge = (dx, dy) => walls.some(c => Math.abs(c.dx-dx) + Math.abs(c.dy-dy) === 1)
  const distance = (c, dx, dy) => Math.abs(c.dx-dx) + Math.abs(c.dy-dy)
  // A hidden landing may have blocked the last Push. A new square or
  // Activation clears this short list. Never assume UNKNOWN means empty.
  const tried = input.cycleIndex && soldierMemory?.x === x && soldierMemory?.y === y
    ? soldierMemory.tried ?? [] : []
  const closing = weights.closing === true
  const moves = []
  const turns = []
  for (const [direction, dx, dy, reverse] of directions) {
    const next = at(dx, dy)
    const ahead = next.contents
    // A TURN leaves us here. Never put a visible enemy directly behind us.
    if (at(-dx, -dy).contents !== "ENEMY_ACTIVE") {
      turns.push({ direction, score: ahead === "ENEMY_ACTIVE" ? 3 :
        direction === self.facing ? 1 : 0 })
    }
    if (self.lastSuccessfulMoveDirection === reverse ||
        ahead === "WALL" || ahead.endsWith("STONE") || ahead === "UNKNOWN") continue
    let score = direction === self.facing ? forward : 0
    let probe = false
    if (ahead !== "EMPTY") {
      if (next.facing === direction || next.facing === reverse) continue
      const landing = at(2*dx, 2*dy).contents
      probe = landing === "UNKNOWN"
      if (probe && tried.includes(direction)) continue
      if (!probe && landing !== "EMPTY" && landing !== "WALL") continue
      const friendly = ahead === "FRIENDLY_ACTIVE"
      score += friendly ? ally : push
      if (landing === "WALL") score += friendly ? allyFall : 40
      if (probe) score += blind
    }
    // A MOVE faces forward. Its rear is the square we vacate. Estimate
    // whether a nearby enemy could step into it before our next Cycle.
    if (enemies.some(c => c !== next && distance(c, 0, 0) === 1)) score -= guard
    for (const enemy of enemies) {
      if (enemy === next) continue
      const facing = directions.find(d => d[0] === enemy.facing)
      if (facing && enemy.dx-facing[1] === dx && enemy.dy-facing[2] === dy) score += 32
      if (distance(enemy, dx, dy) === 1) score += pressure
    }
    if (objective?.targetX != null) {
      const closer = (x-objective.targetX)*dx + (y-objective.targetY)*dy < 0
      score += closer ? 3 : -3
    }
    if (nearEdge(dx, dy)) score -= edge + (closing ? 18 : 0)
    if (nearEdge(0, 0) && !nearEdge(dx, dy)) score += edge + (closing ? 18 : 0)
    moves.push({ direction, score, probe })
  }
  const best = moves.sort((a,b) => b.score-a.score)[0]
  // Waiting can cost the whole Soldier. Seek an Advance before holding.
  if (best && (best.score >= wait || (!input.hasAdvancedThisActivation && best.score > -80))) {
    const direction = best.direction
    return { action: { type: "MOVE", direction },
      soldierMemory: { x, y, tried: best.probe ? [...tried, direction] : tried } }
  }
  const turn = turns.sort((a,b) => b.score-a.score)[0]
  return { action: { type: "TURN", direction: turn?.direction ?? self.facing },
    soldierMemory: { x, y, tried } }
}`

const profiles = {
  cautious: {
    pressure: -5,
    push: 6,
    edge: 10,
    guard: 9,
    forward: 1,
    blind: -14,
    wait: 0,
  },
  reckless: {
    pressure: 6,
    push: 14,
    edge: 2,
    guard: 1,
    forward: 3,
    blind: -3,
    wait: -9,
  },
}

export function trainedStrategy(style: keyof typeof profiles) {
  const hunt = style === "reckless"
  return `// ${hunt ? "Reckless chases contact and takes uncertain Pushes." : "Cautious seeks the interior and defends it."}
// Tune these priorities or override the Action in soldierBrain.
const weights = ${JSON.stringify(profiles[style], null, 2)}

export default {
  soldierBrain(input) {
    return trainedStep(input, { ...weights, closing: input.objective?.signal === 1 })
  },
  selectActivations(input) {
    const { minX, maxX, minY, maxY } = input.board.bounds
    const center = { x: Math.floor((minX+maxX)/2), y: Math.floor((minY+maxY)/2) }
    const closing = input.roundNumber === 4
    const active = s => s.status === "ACTIVE"
    const enemies = input.enemySoldiers.filter(active)
    const orders = input.mySoldiers.filter(active).map(s => {
      const { x, y } = s.position
      const inset = Math.min(x-minX, maxX-x, y-minY, maxY-y)
      const distance = e => Math.abs(x-e.position.x) + Math.abs(y-e.position.y)
      const nearest = enemies.slice().sort((a,b) => distance(a)-distance(b))[0]
      const target = ${hunt ? "nearest?.position ?? center" : "center"}
      const priority = (closing && !inset ? 50 : 0) ${hunt ? "- (nearest ? distance(nearest) : 0)" : "- inset * 4 + (nearest ? distance(nearest) : 0)"}
      return { priority, soldierId: s.id, objective: {
        targetX: target.x, targetY: target.y, signal: closing ? 1 : 0
      } }
    })
    return {
      activationOrders: orders.sort((a,b) => b.priority-a.priority)
        .slice(0, input.activationCount).map(({soldierId, objective}) => ({soldierId, objective})),
      strategyMemory: null
    }
  }
}

${soldierTrainingSource}`
}
