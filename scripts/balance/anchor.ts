// Occupy the interior in pairs. Leave protected Soldiers in place when
// possible so the Advance requirement doesn't break a settled formation.
export const anchorSource = `
const dirs = {UP:[0,-1], RIGHT:[1,0], DOWN:[0,1], LEFT:[-1,0]}
const depth = (x,y,b) => Math.min(x-b.minX,b.maxX-x,y-b.minY,b.maxY-y)
const center = (x,y,b) => Math.abs(x-(b.minX+b.maxX)/2)+Math.abs(y-(b.minY+b.maxY)/2)
const dist = (x,y,a,b) => Math.abs(x-a)+Math.abs(y-b)
export default {
  selectActivations(input) {
    const bounds = input.board.bounds
    const closing = input.roundNumber === 4
    const occupied = input.board.terrainStones.concat(input.board.soldiers.filter(s=>s.position).map(s=>s.position))
    const enemies = input.enemySoldiers.filter(s=>s.status === "ACTIVE")
    const candidates = []
    for (const s of input.mySoldiers) {
      if (s.status !== "ACTIVE") continue
      const {x,y} = s.position
      const [u,v] = dirs[s.facing]
      const edge = depth(x,y,bounds) === 0
      const covered = depth(x-u,y-v,bounds)<0 || occupied.some(p=>p.x===x-u && p.y===y-v)
      const danger = !covered && enemies.some(e=>dist(x-u,y-v,e.position.x,e.position.y)<=2)
      const capture = enemies.some(e=>{
        const [a,b] = dirs[e.facing]
        return dist(x,y,e.position.x-a,e.position.y-b)===1
      })
      if (!edge && covered && !capture) continue
      const priority = (edge ? (closing ? 200 : 60) : 0) + (danger ? 45 : 0) +
        (capture ? 90 : 0) - center(x,y,bounds)
      candidates.push({soldierId:s.id,priority})
    }
    const activationOrders = candidates.sort((a,b)=>b.priority-a.priority)
      .slice(0,input.activationCount).map(({soldierId})=>({soldierId,objective:{bounds,closing}}))
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {bounds,closing} = input.objective
    const {x,y} = input.self.position
    const cells = input.awarenessGrid.cells
    const at = (u,v) => cells.find(c=>c.dx===u && c.dy===v)
    const enemies = cells.filter(c=>c.contents==="ENEMY_ACTIVE")
    const adjacent = (u,v,c) => dist(u,v,c.dx,c.dy)===1
    const touching = enemies.filter(c=>adjacent(0,0,c))
    const last = dirs[input.self.lastSuccessfulMoveDirection]
    const position = (u,v) => 8*depth(x+u,y+v,bounds) - 4*center(x+u,y+v,bounds) -
      (depth(x+u,y+v,bounds)===0 ? (closing ? 160 : 55) : 0)
    let action = {type:"TURN",direction:input.self.facing}
    let best = -10000
    for (const dir of Object.keys(dirs)) {
      const [u,v] = dirs[dir]
      const dest = at(u,v)
      const rear = at(-u,-v)
      if (rear.contents!=="ENEMY_ACTIVE") {
        const covered = rear.contents!=="EMPTY"
        const threatened = !covered && enemies.some(c=>adjacent(-u,-v,c))
        const hold = position(0,0) + (covered ? 16 : 0) - (threatened ? 110 : 0) +
          (dest.contents==="ENEMY_ACTIVE" ? 26 : 0) -
          (input.hasAdvancedThisActivation ? 0 : input.cycleIndex>=10 ? 500 : 55)
        if (hold>best) {best=hold; action={type:"TURN",direction:dir}}
      }
      if (last && u===-last[0] && v===-last[1]) continue
      let score = position(u,v)
      if (dest.contents==="ENEMY_ACTIVE") {
        const [a,b] = dirs[dest.facing]
        const landing = at(2*u,2*v).contents
        if (a*u+b*v!==0 || (landing!=="WALL" && landing!=="EMPTY")) continue
        score += landing==="WALL" ? 240 : 55
      } else if (dest.contents!=="EMPTY") continue
      // A Move exposes the vacated square to every adjacent survivor.
      const victims = enemies.filter(c=>{
        const [a,b] = dirs[c.facing]
        return c.dx-a===u && c.dy-b===v
      })
      score += 260*victims.length
      if (touching.some(c=>c!==dest && !victims.includes(c))) score -= 140
      const friends = cells.filter(c=>c.contents==="FRIENDLY_ACTIVE" && adjacent(u,v,c))
      if (friends.length) score += 10
      if (friends.some(c=>{
        const [a,b] = dirs[c.facing]
        return c.dx-a===u && c.dy-b===v
      })) score += 12
      if (score>best) {best=score; action={type:"MOVE",direction:dir}}
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
