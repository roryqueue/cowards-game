// Offline defender. Selection uses the Round snapshot. Every Cycle rechecks
// contact and facing against the Soldier's fresh local view.
export const sentinelSource = `
const steps = [
  ["UP", 0, -1, "DOWN"], ["RIGHT", 1, 0, "LEFT"],
  ["DOWN", 0, 1, "UP"], ["LEFT", -1, 0, "RIGHT"]
]
const margin = (x, y, b) => Math.min(x-b.minX, b.maxX-x, y-b.minY, b.maxY-y)
const distance = (x, y, u, v) => Math.abs(x-u) + Math.abs(y-v)
const priority = (s, enemies, bounds, closing) => {
  const {x,y} = s.position
  const depth = margin(x,y,bounds)
  const rear = steps.find(step => step[0] === s.facing)
  const exposed = rear && enemies.some(e =>
    distance(x-rear[1],y-rear[2],e.position.x,e.position.y) === 1)
  const contact = enemies.some(e => distance(x,y,e.position.x,e.position.y) === 1)
  return (depth === 0 ? (closing ? 100 : 12) : 0) +
    (exposed ? 20 : 0) + (contact ? 8 : 0) - depth
}

export default {
  selectActivations(input) {
    const bounds = input.board.bounds
    const closing = input.roundNumber === 4
    const enemies = input.enemySoldiers.filter(s => s.status === "ACTIVE")
    const orders = input.mySoldiers.filter(s => s.status === "ACTIVE")
      .map(s => ({soldierId:s.id, rank:priority(s,enemies,bounds,closing)}))
      .sort((a,b) => b.rank - a.rank)
      .slice(0,input.activationCount)
      .map(s => ({soldierId:s.soldierId, objective:{bounds,closing}}))
    return {activationOrders:orders, strategyMemory:{}}
  },
  soldierBrain(input) {
    const {bounds,closing} = input.objective
    const {x,y} = input.self.position
    const cells = input.awarenessGrid.cells
    const at = (u,v) => cells.find(c => c.dx === u && c.dy === v)
    const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")
    const positionScore = (u,v) => {
      const depth = margin(x+u,y+v,bounds)
      const offset = Math.abs(2*(x+u)-bounds.minX-bounds.maxX) +
        Math.abs(2*(y+v)-bounds.minY-bounds.maxY)
      return (depth === 0 ? (closing ? -170 : -45) : 0) - 4*offset
    }
    let best = -Infinity
    let action = null
    const consider = (score,type,direction) => {
      if (score > best) {
        best = score
        action = {type,direction}
      }
    }
    for (const [dir,u,v,reverse] of steps) {
      const rear = at(-u,-v)
      if (rear.contents !== "ENEMY_ACTIVE") {
        const covered = rear.contents !== "EMPTY"
        const threatened = enemies.some(c => distance(c.dx,c.dy,-u,-v) === 1)
        const guard = covered ? 6 : threatened ? -60 : 0
        const face = at(u,v).contents === "ENEMY_ACTIVE" ? 3 : 0
        const stay = input.hasAdvancedThisActivation ? 2 : -1000
        consider(positionScore(0,0)+stay+guard+face,"TURN",dir)
      }

      if (input.self.lastSuccessfulMoveDirection === reverse) continue
      const target = at(u,v)
      const push = target.contents === "ENEMY_ACTIVE"
      let score = positionScore(u,v)
      if (push) {
        if (target.facing === dir || target.facing === reverse) continue
        const beyond = at(2*u,2*v).contents
        if (beyond !== "WALL" && beyond !== "EMPTY") continue
        score += beyond === "WALL" ? 140 : 14
      } else if (target.contents !== "EMPTY") continue

      // The old square becomes our rear. A displaced enemy cannot step
      // straight into it, but a second adjacent enemy could.
      if (enemies.some(c => c !== target && Math.abs(c.dx)+Math.abs(c.dy) === 1))
        score -= 65
      for (const [facing,dx,dy] of steps) {
        const neighbor = at(u+dx,v+dy)
        if (neighbor.contents === "ENEMY_ACTIVE" && neighbor.facing === facing)
          score += 120
      }
      consider(score,"MOVE",dir)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
