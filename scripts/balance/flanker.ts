// Start toward the nearest exposed rear, then recompute routes in each
// Soldier's local view so a head-on obstacle can be bypassed on either side.
export const flankerSource = `
const vectors = {UP:[0,-1], RIGHT:[1,0], DOWN:[0,1], LEFT:[-1,0]}
const directions = Object.keys(vectors)
const behind = (x,y,facing) => {
  const [a,b] = vectors[facing]
  return [x-a,y-b]
}
const gap = (x,y,[a,b]) => Math.abs(x-a) + Math.abs(y-b)
const depth = (x,y,b) => Math.min(x-b.minX,b.maxX-x,y-b.minY,b.maxY-y)
export default {
  selectActivations(input) {
    const bounds = input.board.bounds
    const closing = input.roundNumber === 4
    const taken = input.board.terrainStones.concat(input.board.soldiers.filter(s => s.position).map(s => s.position))
    const enemies = input.enemySoldiers.filter(s => s.status === "ACTIVE")
    const openings = enemies.filter(s => s.facing)
      .map(s => behind(s.position.x,s.position.y,s.facing))
      .filter(([x,y]) => depth(x,y,bounds) >= 0 && !taken.some(p => p.x === x && p.y === y))
    const targets = openings.length ? openings : enemies.map(s => [s.position.x,s.position.y])
    const orders = input.mySoldiers.filter(s => s.status === "ACTIVE").map(s => {
      const {x,y} = s.position
      const goal = targets.slice().sort((a,b) => gap(x,y,a)-gap(x,y,b))[0] ??
        [(bounds.minX+bounds.maxX)/2,(bounds.minY+bounds.maxY)/2]
      const range = gap(x,y,goal)
      const urgency = (range === 1 ? 50 : 0) + (depth(x,y,bounds) === 0 ? (closing ? 100 : 16) : 0)
      return {soldierId:s.id, objective:{bounds,closing,goal}, priority:urgency-range}
    })
    const activationOrders = orders.sort((a,b) => b.priority-a.priority)
      .slice(0,input.activationCount).map(({soldierId,objective}) => ({soldierId,objective}))
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {goal,bounds,closing} = input.objective
    const {x,y} = input.self.position
    const cells = input.awarenessGrid.cells
    const at = (u,v) => cells.find(c => c.dx === u && c.dy === v)
    const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")
    const touching = enemies.filter(c => Math.abs(c.dx)+Math.abs(c.dy) === 1)
    // Flood from every reachable enemy rear through empty squares.
    const routes = []
    for (const enemy of enemies) {
      if (!enemy.facing) continue
      const rear = at(...behind(enemy.dx,enemy.dy,enemy.facing))
      if (rear && rear.contents === "EMPTY") routes.push({cell:rear,length:0})
    }
    for (let i=0; i<routes.length; i++) {
      const {cell,length} = routes[i]
      for (const dir of directions) {
        const [a,b] = vectors[dir]
        const next = at(cell.dx+a,cell.dy+b)
        if (next && next.contents === "EMPTY" && !routes.some(r => r.cell === next))
          routes.push({cell:next,length:length+1})
      }
    }
    let action = {type:"TURN",direction:input.self.facing}
    let best = -10000
    for (const dir of directions) {
      const [u,v] = vectors[dir]
      const dest = at(u,v)
      const back = at(-u,-v)
      if (input.hasAdvancedThisActivation && back.contents !== "ENEMY_ACTIVE") {
        const threat = enemies.some(c => gap(c.dx,c.dy,[-u,-v]) === 1)
        const stay = (dest.contents === "ENEMY_ACTIVE" ? 12 : 0) -
          (threat && back.contents === "EMPTY" ? 50 : 0) -
          (depth(x,y,bounds) === 0 ? 90 : 0)
        if (stay > best) { best = stay; action = {type:"TURN",direction:dir} }
      }
      if (input.self.lastSuccessfulMoveDirection === directions[(directions.indexOf(dir)+2)%4]) continue
      const route = routes.find(r => r.cell === dest)
      const d = depth(x+u,y+v,bounds)
      let score = d === 0 ? (closing ? -140 : -34) : 2*d
      if (dest.contents === "ENEMY_ACTIVE") {
        const vector = vectors[dest.facing]
        if (!vector || u*vector[0]+v*vector[1] !== 0) continue
        const landing = at(2*u,2*v).contents
        if (landing !== "WALL" && landing !== "EMPTY") continue
        score += landing === "WALL" ? 180 : 45
      } else if (dest.contents !== "EMPTY") continue
      else if (route) score += route.length === 0 ? 240 : 38 - 9*route.length
      else score += 10 + 6*(gap(x,y,goal)-gap(x+u,y+v,goal))
      if (touching.some(c => c !== dest)) score -= 68
      if (score > best) { best = score; action = {type:"MOVE",direction:dir} }
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
