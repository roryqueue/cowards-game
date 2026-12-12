// Give interceptors different approaches to the same opponent. Once a
// Soldier has advanced, it can pin a contact while a teammate closes in.
export const pincerSource = `
const axes = [
  {d:"UP",i:0,j:-1,r:"DOWN"}, {d:"DOWN",i:0,j:1,r:"UP"},
  {d:"RIGHT",i:1,j:0,r:"LEFT"}, {d:"LEFT",i:-1,j:0,r:"RIGHT"}
]
const reach = (p,q) => Math.abs(p.x-q.x)+Math.abs(p.y-q.y)
const depth = (p,b) => Math.min(p.x-b.minX,b.maxX-p.x,p.y-b.minY,b.maxY-p.y)
const active = s => s.status === "ACTIVE"
export default {
  selectActivations(input) {
    const box = input.board.bounds
    const finalRound = input.roundNumber === 4
    const own = input.mySoldiers.filter(active)
    const blocked = input.board.terrainStones.concat(input.board.soldiers
      .filter(s => s.position && s.status === "STONE").map(s => s.position))
    const bids = []
    for (const enemy of input.enemySoldiers.filter(active)) {
      const e = enemy.position
      for (const {d,i,j,r} of axes) {
        const post = {x:e.x-i,y:e.y-j}
        if (depth(post,box)<0 || blocked.some(t => !reach(t,post))) continue
        const side = enemy.facing !== d && enemy.facing !== r
        const exits = depth({x:e.x+i,y:e.y+j},box)
        for (const unit of own) {
          const dist = reach(unit.position,post)
          const ready = side && !dist && unit.lastSuccessfulMoveDirection !== r
          const edge = depth(unit.position,box) === 0
          const bid = (ready ? 80 : 0) + (edge ? (finalRound ? 200 : 44) : 0)
            + (side ? 8 : 0) + 5*depth(post,box) - 2*exits - 6*dist
          bids.push({unit,post,enemy,bid})
        }
      }
    }
    const chosen = []
    for (let n=0; n<input.activationCount && n<own.length; n++) {
      let best = null, max = -Infinity
      for (const b of bids) {
        if (chosen.some(c => c.unit===b.unit)) continue
        const crowd = chosen.some(c => !reach(c.post,b.post))
        const pair = chosen.filter(c => c.enemy===b.enemy).length
        const value = b.bid + (pair === 1 ? 13 : 0) - (crowd ? 60 : 0)
        if (value > max) { best = b; max = value }
      }
      const free = own.find(s => !chosen.some(c => c.unit === s))
      chosen.push(best ?? {unit:free,post:free.position})
    }
    return {activationOrders:chosen.map(c => ({
      soldierId:c.unit.id, objective:{box,finalRound,post:c.post}
    })),strategyMemory:{}}
  },
  soldierBrain(input) {
    const {box,finalRound,post} = input.objective
    const cells = input.awarenessGrid.cells
    const at = (x,y) => cells.find(c => c.dx===x && c.dy===y)
    const enemy = c => c.contents==="ENEMY_ACTIVE"
    const open = c => c.contents==="EMPTY"
    const adjacent = axes.filter(a => enemy(at(a.i,a.j)))
    const value = c => {
      const p = {x:c.absoluteX,y:c.absoluteY}
      const ring = depth(p,box)
      return ring*6 - 8*reach(p,post) - (ring ? 0 : finalRound ? 155 : 43)
    }
    const options = []
    for (const {d,i,j,r} of axes) {
      const dest = at(i,j), rear = at(-i,-j)
      if (!enemy(rear)) {
        const exposed = open(rear) && axes.some(a => enemy(at(a.i-i,a.j-j)))
        const guard = exposed ? -130 : open(rear) ? 0 : 7
        const wait = input.hasAdvancedThisActivation ? 0 :
          adjacent.length && input.cycleIndex < input.maxCycles-1 ? -42 : -900
        const score = value(at(0,0)) + guard + wait + (enemy(dest) ? 23 : 0)
        options.push({score,action:{type:"TURN",direction:d}})
      }
      if (input.self.lastSuccessfulMoveDirection===r) continue
      let score = value(dest)
      if (enemy(dest)) {
        if (dest.facing===d || dest.facing===r) continue
        const end = at(2*i,2*j)
        if (end.contents==="WALL") score += 340
        else if (open(end)) score += 106 + (value(dest)-value(end))/2
        else continue
      } else if (!open(dest)) continue
      if (adjacent.some(a => a.d!==d)) score -= 115
      for (const a of axes) {
        const near = at(i+a.i,j+a.j)
        if (!enemy(near)) continue
        if (near.facing===a.d) score += 245
        else if (near.facing===a.r) score += a.d===d ? 16 : -13
        else score += 29
      }
      options.push({score,action:{type:"MOVE",direction:d}})
    }
    const decision = options.sort((a,b) => b.score-a.score)[0]
    return {action:decision?.action ?? {type:"TURN",direction:input.self.facing},soldierMemory:{}}
  }
}
`.trim()
