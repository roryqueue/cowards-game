// Press cuts off routes to the interior, then drives exposed sides outward.
export const pressSource = `
const lanes = [
  ["RIGHT",1,0,"LEFT"], ["LEFT",-1,0,"RIGHT"],
  ["UP",0,-1,"DOWN"], ["DOWN",0,1,"UP"]
]
const norm = (x,y) => Math.abs(x)+Math.abs(y)
const inset = (b,x,y) => Math.min(x-b.minX,b.maxX-x,y-b.minY,b.maxY-y)
const active = s => s.status === "ACTIVE"

export default {
  selectActivations(input) {
    const b = input.board.bounds
    const last = input.roundNumber === 4
    const enemies = input.enemySoldiers.filter(active)
    const centerX = (b.minX+b.maxX)/2
    const centerY = (b.minY+b.maxY)/2
    const options = input.mySoldiers.filter(active).map(s => {
      const {x,y} = s.position
      let priority = -Infinity
      let intercept = {x:centerX,y:centerY}
      for (const e of enemies) {
        const u = e.position.x, v = e.position.y
        const distance = norm(x-u,y-v)
        const sideOn = (x===u ? ["LEFT","RIGHT"] : ["UP","DOWN"]).includes(e.facing)
        const chance = distance === 1 && sideOn ? 35 : 0
        const score = chance - 3*distance - norm(u-centerX,v-centerY) - norm(x-centerX,y-centerY)
        if (score > priority) {
          priority = score
          intercept = {x:u+Math.sign(centerX-u), y:v+Math.sign(centerY-v)}
        }
      }
      if (inset(b,x,y) === 0) priority += last ? 150 : 46
      return {priority, order:{soldierId:s.id, objective:{b,last,intercept}}}
    })
    const activationOrders = options.sort((a,b) => b.priority-a.priority)
      .slice(0,input.activationCount).map(o => o.order)
    return {activationOrders, strategyMemory:{}}
  },
  soldierBrain(input) {
    const {b,last,intercept} = input.objective
    const grid = input.awarenessGrid.cells
    const cell = (x,y) => grid.find(c => c.dx === x && c.dy === y)
    const foes = grid.filter(c => c.contents === "ENEMY_ACTIVE")
    const value = (x,y) => {
      const u = input.self.position.x+x, v = input.self.position.y+y
      const depth = inset(b,u,v)
      const route = norm(u-intercept.x,v-intercept.y)
      return 6*depth - 3*route - (depth === 0 ? (last ? 140 : 30) : 0)
    }
    let best = -Infinity
    let action
    const offer = (score,type,direction) => {
      if (score > best) { action = {type,direction}; best = score }
    }
    for (const [d,x,y,opposite] of lanes) {
      const next = cell(x,y)
      const behind = cell(-x,-y)
      const contact = next.contents === "ENEMY_ACTIVE"
      if (behind.contents !== "ENEMY_ACTIVE") {
        const risk = behind.contents === "EMPTY" && foes.some(e => norm(e.dx+x,e.dy+y)===1)
        const guard = (contact ? 20 : 0) - (risk ? 55 : 0)
        const wait = input.hasAdvancedThisActivation ? 0 : -500
        offer(value(0,0)+guard+wait,"TURN",d)
      }
      if (input.self.lastSuccessfulMoveDirection === opposite) continue
      let pressure = 0
      if (contact) {
        if (next.facing === d || next.facing === opposite) continue
        const landing = cell(2*x,2*y)
        if (landing.contents === "WALL") pressure = 260
        else if (landing.contents === "EMPTY") {
          const from = inset(b,next.absoluteX,next.absoluteY)
          const to = inset(b,landing.absoluteX,landing.absoluteY)
          pressure = 68 + 22*(from-to) + (to === 0 ? 40 : 0)
        } else continue
      } else if (next.contents !== "EMPTY") continue
      for (const [facing,dx,dy] of lanes) {
        const neighbor = cell(x+dx,y+dy)
        if (neighbor.contents !== "ENEMY_ACTIVE") continue
        if (neighbor.facing === facing) pressure += 200
        else if (d === facing) pressure += 16
      }
      const exposed = foes.some(e => e !== next && norm(e.dx,e.dy) === 1)
      offer(value(x,y)+pressure-(exposed ? 80 : 0),"MOVE",d)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
