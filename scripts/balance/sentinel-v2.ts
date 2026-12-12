// Independent copy of the frozen defender. Infer lost ground only from
// observed positions and memory. Never feed Chronicle events into decisions.
export const sentinelV2Source = `
const steps = [
  ["UP", 0, -1, "DOWN"], ["RIGHT", 1, 0, "LEFT"],
  ["DOWN", 0, 1, "UP"], ["LEFT", -1, 0, "RIGHT"]
]
const margin = (x, y, b) => Math.min(x-b.minX, b.maxX-x, y-b.minY, b.maxY-y)
const distance = (x, y, u, v) => Math.abs(x-u) + Math.abs(y-v)
const radius = (x,y,b) => distance(x,y,(b.minX+b.maxX)/2,(b.minY+b.maxY)/2)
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
    // An idle Soldier cannot have moved voluntarily. Keep its original
    // radius until selected, even if it was displaced several times.
    const idle = input.strategyMemory?.idle ?? []
    const ranked = input.mySoldiers.filter(s => s.status === "ACTIVE")
      .map(s => {
        const {x,y} = s.position
        const r = radius(x,y,bounds)
        const home = Math.min(r,idle.find(p => p.id === s.id)?.home ?? r)
        const rescue = home < r ? 36 + 4*(r-home) : 0
        return {id:s.id,home,rank:priority(s,enemies,bounds,closing)+rescue}
      }).sort((a,b) => b.rank - a.rank)
    const orders = ranked.slice(0,input.activationCount)
      .map(s => ({soldierId:s.id, objective:{bounds,closing,home:s.home}}))
    return {activationOrders:orders, strategyMemory:{
      idle:ranked.slice(input.activationCount).map(({id,home}) => ({id,home}))
    }}
  },
  soldierBrain(input) {
    const {bounds,closing} = input.objective
    const {x,y} = input.self.position
    const r = radius(x,y,bounds)
    const memory = input.soldierMemory ?? {}
    const home = Math.min(r, memory.expected ?? r, memory.goal ?? r,
      input.cycleIndex === 0 ? input.objective.home : r)
    const recovering = home < r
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

      if (recovering) {
        // Prefer a direct return, then an open route around the blocker.
        const next = radius(x+u,y+v,bounds)
        const route = steps.some(([d,i,j]) => d !== reverse &&
          at(u+i,v+j).contents === "EMPTY" && radius(x+u+i,y+v+j,bounds) < next)
        score += 38*(r-next) + (route ? 16 : 0) + (push ? 24 : 0)
      }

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
    // A legal MOVE changes our expected position. A later outward difference
    // is displacement, even across a gap between Activations.
    const step = steps.find(s => s[0] === action.direction)
    const expected = action.type === "MOVE" ? radius(x+step[1],y+step[2],bounds) : r
    return {action,soldierMemory:{expected,goal:recovering ? home : expected}}
  }
}
`.trim()
