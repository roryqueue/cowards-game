// Recruit scouts with short approaches to uncovered backs. Refresh the
// final two steps from local vision, leaving room for the next Cycle.
export const scoutSource = `
const bearings = [
  {name:"UP", x:0, y:-1}, {name:"RIGHT", x:1, y:0},
  {name:"DOWN", x:0, y:1}, {name:"LEFT", x:-1, y:0}
]
const offset = (p,d,n=1) => ({x:p.x+n*d.x, y:p.y+n*d.y})
const back = (p,facing) => offset(p,bearings.find(d => d.name===facing),-1)
const gap = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
const clearance = (p,b) => Math.min(p.x-b.minX,p.y-b.minY,b.maxX-p.x,b.maxY-p.y)
const freeToGo = (dir,prior) => {
  const last = bearings.find(d=>d.name===prior)
  return !last || dir.x*last.x+dir.y*last.y!==-1
}

export default {
  selectActivations(input) {
    const b = input.board.bounds
    const center = {x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2}
    const targets = input.enemySoldiers.filter(s=>s.status==="ACTIVE")
    const occupied = input.board.soldiers.filter(s=>s.position).map(s=>s.position).concat(input.board.terrainStones)
    const lanes = targets.map(s=>back(s.position,s.facing))
      .filter(p=>clearance(p,b)>=0 && !occupied.some(o=>gap(o,p)===0))
    const last = input.roundNumber===4
    const candidates = input.mySoldiers.filter(s=>s.status==="ACTIVE").map(s=>{
      const p = s.position
      const range = t => 5*gap(t,p)+gap(t,center)
      const target = lanes.slice().sort((a,b)=>range(a)-range(b))[0] || center
      const exposed = targets.some(e=>gap(e.position,back(p,s.facing))===1)
      const danger = clearance(p,b)===0 ? (last ? 130 : 32) : 0
      const rank = danger + (exposed ? 17 : 0) + (gap(target,p)===1 ? 75 : 0) - range(target)
      return {rank,order:{soldierId:s.id,objective:{b,center,last,target}}}
    })
    const activationOrders = candidates.sort((a,b)=>b.rank-a.rank).slice(0,input.activationCount).map(c=>c.order)
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {b,center,last,target} = input.objective
    const origin = input.self.position
    const cells = input.awarenessGrid.cells
    const cell = p => cells.find(c=>c.absoluteX===p.x && c.absoluteY===p.y)
    const enemies = cells.filter(c=>c.contents==="ENEMY_ACTIVE")
      .map(c=>({x:c.absoluteX,y:c.absoluteY,facing:c.facing}))
    const rears = enemies.map(e=>back(e,e.facing)).filter(p=>cell(p)?.contents==="EMPTY")
    const safe = p => clearance(p,b)===0 ? (last ? -180 : -32) : 0
    const actions = []
    for (const d of bearings) {
      const next = offset(origin,d)
      const behind = offset(origin,d,-1)
      const rearCell = cell(behind).contents
      if (rearCell!=="ENEMY_ACTIVE") {
        const covered = rearCell!=="EMPTY"
        const danger = !covered && enemies.some(e=>gap(e,behind)===1)
        const guard = (danger ? -90 : covered ? 3 : 0) + (cell(next).contents==="ENEMY_ACTIVE" ? 8 : 0)
        const wait = input.hasAdvancedThisActivation ? 0 : -1000
        actions.push({score:safe(origin)+guard+wait,action:{type:"TURN",direction:d.name}})
      }
      if (!freeToGo(d,input.self.lastSuccessfulMoveDirection)) continue
      const front = cell(next)
      let score = safe(next) + 5*(gap(origin,center)-gap(next,center))
      if (front.contents==="ENEMY_ACTIVE") {
        const face = bearings.find(v=>v.name===front.facing)
        if (face.x*d.x+face.y*d.y!==0) continue
        const landing = cell(offset(next,d)).contents
        if (landing!=="WALL" && landing!=="EMPTY") continue
        score += landing==="WALL" ? 250 : 42
      } else if (front.contents!=="EMPTY") continue
      const hits = rears.filter(r=>gap(r,next)===0).length
      score += hits*300
      if (!hits && input.cycleIndex+1<input.maxCycles) {
        // A second straight or perpendicular step can reach a rear.
        const near = rears.filter(r=>gap(r,next)===1 && gap(r,origin)>0)
        if (near.length) score += 48+10*near.length
        else if (rears.length) score += 24-7*Math.min(...rears.map(r=>gap(r,next)))
        else score += 8*(gap(target,origin)-gap(target,next))
      }
      // After moving, the square just vacated is our vulnerable rear.
      if (enemies.some(e=>gap(e,origin)===1 && gap(e,next)!==0)) score -= 80
      actions.push({score,action:{type:"MOVE",direction:d.name}})
    }
    return {action:actions.sort((a,b)=>b.score-a.score)[0].action,soldierMemory:{}}
  }
}
`.trim()
