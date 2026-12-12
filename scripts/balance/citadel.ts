// Reserve distinct central posts each Round. A Soldier can break formation
// to claim an exposed rear square or force an opponent off the board.
export const citadelSource = `
const compass = [["UP",0,-1,"DOWN"],["RIGHT",1,0,"LEFT"],["DOWN",0,1,"UP"],["LEFT",-1,0,"RIGHT"]]
const delta = (x,y) => Math.abs(x)+Math.abs(y)
const distance = (a,b) => delta(a.x-b.x,a.y-b.y)

export default {
  selectActivations(input) {
    const {bounds,terrainStones} = input.board
    const {minX,minY,maxX,maxY} = bounds
    const cx = (minX+maxX)/2
    const cy = (minY+maxY)/2
    const allies = input.mySoldiers.filter(s => s.status === "ACTIVE")
    const enemies = input.enemySoldiers.filter(s => s.status === "ACTIVE")
    const occupied = terrainStones.concat(input.board.soldiers
      .filter(s => s.position && (s.status === "STONE" || allies.some(a => a.id === s.id)))
      .map(s => s.position))
    const posts = []
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (delta(x-cx,y-cy) <= 3 && !occupied.some(p => p.x === x && p.y === y))
          posts.push({x,y})
      }
    }
    const urgency = s => {
      const {x,y} = s.position
      const border = x === minX || x === maxX || y === minY || y === maxY
      const close = enemies.some(e => distance(s.position,e.position) <= 2)
      const radius = delta(x-cx,y-cy)
      return (border ? 60 : 0) + (close ? 14 : 0) + (radius > 1 ? 9 : 0) - radius
    }
    const activationOrders = allies.sort((a,b) => urgency(b)-urgency(a))
      .slice(0,input.activationCount).map(s => {
        const cost = p => 4*delta(p.x-cx,p.y-cy) + distance(p,s.position)
        const post = posts.sort((a,b) => cost(a)-cost(b)).shift() || {x:cx,y:cy}
        return {soldierId:s.id, objective:{cx,cy,post,bounds}}
      })
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {cx,cy,post,bounds} = input.objective
    const {x,y} = input.self.position
    const cells = input.awarenessGrid.cells
    const at = (dx,dy) => cells.find(c => c.dx === dx && c.dy === dy)
    const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")
    const value = (u,v) => {
      const rim = u === bounds.minX || u === bounds.maxX || v === bounds.minY || v === bounds.maxY
      return -9*delta(u-cx,v-cy) - 6*delta(u-post.x,v-post.y) - (rim ? 50 : 0)
    }
    const choices = []
    for (const [direction,dx,dy,reverse] of compass) {
      const front = at(dx,dy)
      const rear = at(-dx,-dy)
      if (rear.contents !== "ENEMY_ACTIVE") {
        const risk = enemies.some(e => delta(e.dx+dx,e.dy+dy) === 1)
        const cover = rear.contents !== "EMPTY" ? 7 : risk ? -90 : 0
        const face = front.contents === "ENEMY_ACTIVE" ? 4 : 0
        const wait = input.hasAdvancedThisActivation ? 1 : -1000
        choices.push({score:value(x,y)+cover+face+wait,action:{type:"TURN",direction}})
      }
      if (input.self.lastSuccessfulMoveDirection === reverse) continue
      let score = value(x+dx,y+dy)
      if (front.contents === "ENEMY_ACTIVE") {
        if (front.facing === direction || front.facing === reverse) continue
        const beyond = at(2*dx,2*dy)
        if (beyond.contents === "WALL") score += 210
        else if (beyond.contents === "EMPTY") score += 22
        else continue
      } else if (front.contents !== "EMPTY") continue
      if (enemies.some(e => e !== front && delta(e.dx,e.dy) === 1)) score -= 110
      for (const [facing,i,j] of compass) {
        const neighbor = at(dx+i,dy+j)
        if (neighbor.contents === "ENEMY_ACTIVE" && neighbor.facing === facing) score += 180
        if (neighbor.contents === "FRIENDLY_ACTIVE") score += 2
      }
      choices.push({score,action:{type:"MOVE",direction}})
    }
    const best = choices.sort((a,b) => b.score-a.score)[0]
    return {action:best.action,soldierMemory:{}}
  }
}
`.trim()
