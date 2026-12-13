// Keep a head-on pin with an idle Soldier. Send another Soldier around
// the contact, avoiding entry into an enemy's lateral Push lane.
export const relaySource = `
const step = {UP:[0,-1],DOWN:[0,1],LEFT:[-1,0],RIGHT:[1,0]}
const dirs = Object.entries(step)
const gap = (x,y) => Math.abs(x)+Math.abs(y)
const depth = (x,y,b) => Math.min(x-b.minX,y-b.minY,b.maxX-x,b.maxY-y)
const live = s => s.status==="ACTIVE"
export default {
  selectActivations(input) {
    const b = input.board.bounds, closing = input.roundNumber===4
    const own = input.mySoldiers.filter(live)
    const foes = input.enemySoldiers.filter(live)
    const occupied = input.board.terrainStones.concat(input.board.soldiers
      .filter(s=>s.position).map(s=>s.position))
    const free = (x,y) => !occupied.some(p=>p.x===x && p.y===y)
    const targets = []
    for (const e of foes) {
      const {x,y} = e.position, [a,c] = step[e.facing]
      const pinned = own.some(s=>s.position.x===x+a && s.position.y===y+c)
      for (const [u,v] of Object.values(step)) {
        const gx=x-u, gy=y-v, dot=a*u+c*v
        if (dot<0 || depth(gx,gy,b)<0 || !free(gx,gy)) continue
        targets.push({x:gx,y:gy,rear:dot===1,bonus:(pinned?16:0)+(dot?14:0)})
      }
    }
    targets.push({x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,bonus:-9})
    const orders = []
    for (const s of own) {
      const {x,y}=s.position
      const rim = depth(x,y,b)===0
      const contact = foes.filter(e=>gap(e.position.x-x,e.position.y-y)===1)
      const ready = contact.some(e=>{
        const u=e.position.x-x,v=e.position.y-y,[a,c]=step[e.facing]
        const [m,n]=step[s.lastSuccessfulMoveDirection] || [0,0]
        return u*a+v*c===0 && m*u+n*v>=0 && free(x+2*u,y+2*v)
      })
      const score = p => p.bonus-7*gap(p.x-x,p.y-y)
      const goal = targets.slice().sort((a,b)=>score(b)-score(a))[0]
      const capture = targets.some(p=>p.rear && gap(p.x-x,p.y-y)===1)
      if (contact.length && !ready && !capture && !rim) continue
      const rank = (capture?240:0)+(ready?126:0)+(rim?(closing?190:62):0)+score(goal)
      orders.push({rank,order:{soldierId:s.id,objective:{b,closing,goal}}})
    }
    return {activationOrders:orders.sort((a,b)=>b.rank-a.rank)
      .slice(0,input.activationCount).map(o=>o.order),strategyMemory:{}}
  },
  soldierBrain(input) {
    const {b,closing,goal}=input.objective
    const {x,y}=input.self.position, grid=input.awarenessGrid.cells
    const at=(u,v)=>grid.find(c=>c.dx===u && c.dy===v)
    const foes=grid.filter(c=>c.contents==="ENEMY_ACTIVE")
    const near=foes.filter(e=>gap(e.dx,e.dy)===1)
    const [m,n]=step[input.self.lastSuccessfulMoveDirection] || [0,0]
    const value=(u,v)=>{
      const ring=depth(x+u,y+v,b)
      return 5*ring-6*gap(x+u-goal.x,y+v-goal.y)-(ring?0:closing?175:50)
    }
    let action={type:"TURN",direction:input.self.facing}, best=-10000
    const offer=(score,type,direction)=>{
      if (score>best) {best=score;action={type,direction}}
    }
    for (const [d,[u,v]] of dirs) {
      const cell=at(u,v), rear=at(-u,-v)
      const push=cell.contents==="ENEMY_ACTIVE"
      if (rear.contents!=="ENEMY_ACTIVE") {
        const danger=rear.contents==="EMPTY" && foes.some(e=>gap(e.dx+u,e.dy+v)===1)
        const wait=input.hasAdvancedThisActivation ? 0 :
          near.length && input.cycleIndex+1<input.maxCycles ? -85 : -900
        offer(value(0,0)+wait+(push?48:0)-(danger?190:0),"TURN",d)
      }
      if (m*u+n*v<0) continue
      let score=value(u,v)+11
      if (push) {
        const [a,c]=step[cell.facing], landing=at(2*u,2*v)
        if (a*u+c*v) continue
        if (landing.contents==="WALL") score+=510
        else if (landing.contents==="EMPTY") {
          score+=136
          if (at(2*u-a,2*v-c)?.contents==="FRIENDLY_ACTIVE") score+=350
          if (grid.some(p=>p.contents==="FRIENDLY_ACTIVE" &&
            p.dx-step[p.facing][0]===2*u && p.dy-step[p.facing][1]===2*v)) score-=315
        } else continue
      } else if (cell.contents!=="EMPTY") continue
      for (const e of foes) {
        if (e===cell) continue
        const [a,c]=step[e.facing], i=e.dx-u,j=e.dy-v
        if (i===a && j===c) score+=380
        else if (gap(e.dx,e.dy)===1) score-=170
        else if (gap(i,j)===1) {
          if (i===u && j===v) score+=a*i+c*j===0 ? 72 : 21
          else score-=at(u-i,v-j).contents==="EMPTY" ? 72 : 25
        } else if (gap(i-a,j-c)===1 && at(e.dx-a,e.dy-c)?.contents==="EMPTY") score+=43
      }
      offer(score,"MOVE",d)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()

// Admit pinned Soldiers to the existing ranking. They still compete for
// slots and use the very same SoldierBrain if selected.
export const relayOpenSource = relaySource.replace(
  "if (contact.length && !ready && !capture && !rim) continue",
  "",
)
