// Plan distinct approaches around terrain at Round start. A teammate
// holding a pin leaves its partner free to take the exposed rear.
export const harrierSource = `
const compass = {UP:[0,-1],RIGHT:[1,0],DOWN:[0,1],LEFT:[-1,0]}
const steps = Object.entries(compass)
const range = (x,y) => Math.abs(x)+Math.abs(y)
const margin = (x,y,b) => Math.min(x-b.minX,b.maxX-x,y-b.minY,b.maxY-y)
const forward = (s,u,v) => {
  const [a,b] = compass[s.lastSuccessfulMoveDirection] || [0,0]
  return a*u+b*v>=0
}
export default {
  selectActivations(input) {
    const b=input.board.bounds, closing=input.roundNumber===4
    const own=input.mySoldiers.filter(s=>s.status==="ACTIVE")
    const foes=input.enemySoldiers.filter(s=>s.status==="ACTIVE")
    const occupied=input.board.terrainStones.concat(input.board.soldiers
      .filter(s=>s.position).map(s=>s.position))
    const key=(x,y)=>x+","+y
    const solid=new Set(occupied.map(p=>key(p.x,p.y)))
    const options=[]
    for (const s of own) {
      const x=s.position.x, y=s.position.y
      const edge=margin(x,y,b)===0
      const adjacent=foes.filter(e=>range(x-e.position.x,y-e.position.y)===1)
      // Search from each Soldier, stopping at first contact. A Soldier
      // entering contact cannot walk away safely while the enemy stays.
      const paths=[{x,y,path:[]}]
      const seen=new Set(solid)
      let best=0
      const bid=(score,route)=>{
        best=Math.max(best,score)
        options.push({s,score:score+(edge?(closing?420:56):0),route})
      }
      for (let n=0;n<paths.length;n++) {
        const node=paths[n], path=node.path
        let contact=false
        for (const e of foes) {
          const i=e.position.x-node.x, j=e.position.y-node.y
          if (range(i,j)!==1) continue
          contact=true
          const [a,c]=compass[e.facing]
          const rear=i===a && j===c
          const side=i*a+j*c===0
          if (!rear && !side) continue
          const pin=own.some(t=>t.position.x===e.position.x+a && t.position.y===e.position.y+c)
          if (!path.length) {
            if (side && forward(s,i,j) && !solid.has(key(x+2*i,y+2*j)))
              bid(195,[{x:x+i,y:y+j}])
          } else {
            const last=path.length===1?s.position:path[path.length-2]
            if (!rear && (node.x-last.x!==i || node.y-last.y!==j)) continue
            bid((rear?(path.length===1?340:111):75)+(pin?40:0)-9*path.length,path)
          }
        }
        if (contact || path.length===11) continue
        for (const [, [u,v]] of steps) {
          const p=node.x+u, q=node.y+v
          if (!path.length && !forward(s,u,v)) continue
          if (margin(p,q,b)<0 || seen.has(key(p,q))) continue
          seen.add(key(p,q))
          paths.push({x:p,y:q,path:path.concat({x:p,y:q})})
        }
      }
      if (edge || (!best && !adjacent.length && paths.length>1)) bid(1,[])
    }
    const activationOrders=[], claimed=new Set()
    for (const {s,route} of options.sort((a,b)=>b.score-a.score)) {
      if (activationOrders.length===input.activationCount) break
      if (activationOrders.some(o=>o.soldierId===s.id)) continue
      const goal=route[route.length-1]
      if (goal && claimed.has(key(goal.x,goal.y))) continue
      if (goal) claimed.add(key(goal.x,goal.y))
      activationOrders.push({soldierId:s.id,objective:{b,closing,route}})
    }
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {b,closing,route}=input.objective
    const {x,y}=input.self.position
    const cells=input.awarenessGrid.cells
    const at=(i,j)=>cells.find(c=>c.dx===i && c.dy===j)
    const threats=cells.filter(c=>c.contents==="ENEMY_ACTIVE")
    const contact=threats.filter(c=>range(c.dx,c.dy)===1)
    const next=route[route.findIndex(p=>p.x===x && p.y===y)+1]
    const terrain=(x,y)=>{
      const d=margin(x,y,b)
      return d*6-(d===0?(closing?220:48):0)
    }
    let action={type:"TURN",direction:input.self.facing}, best=-Infinity
    const tryAction=(type,direction,score)=>{
      if (score>best) {action={type,direction};best=score}
    }
    for (const [d,[u,v]] of steps) {
      const dest=at(u,v), back=at(-u,-v)
      if (back.contents!=="ENEMY_ACTIVE") {
        const cover=back.contents!=="EMPTY"
        const near=threats.some(e=>range(e.dx+u,e.dy+v)===1)
        const cost=input.hasAdvancedThisActivation?0:
          contact.length && input.cycleIndex+1<input.maxCycles ? 90 : 900
        tryAction("TURN",d,terrain(x,y)-cost+(cover?13:near?-180:0)+
          (dest.contents==="ENEMY_ACTIVE"?55:0))
      }
      if (!forward(input.self,u,v)) continue
      let score=terrain(x+u,y+v)+8
      if (next && next.x===x+u && next.y===y+v) score+=44
      if (dest.contents==="ENEMY_ACTIVE") {
        const [a,c]=compass[dest.facing], beyond=at(2*u,2*v)
        if (a*u+c*v!==0) continue
        if (beyond.contents==="WALL") score+=560
        else if (beyond.contents==="EMPTY") {
          score+=152
          if (at(2*u-a,2*v-c).contents==="FRIENDLY_ACTIVE") score+=380
          for (const ally of cells.filter(p=>p.contents==="FRIENDLY_ACTIVE")) {
            const [i,j]=compass[ally.facing]
            if (ally.dx-i===2*u && ally.dy-j===2*v) score-=350
          }
        } else continue
      } else if (dest.contents!=="EMPTY") continue
      if (contact.some(e=>e!==dest)) score-=470
      for (const e of threats) {
        if (e===dest) continue
        const i=e.dx-u, j=e.dy-v, [a,c]=compass[e.facing]
        if (i===a && j===c) score+=455
        else if (range(i,j)===1) {
          if (i===u && j===v) score+=a*i+c*j===0?98:15
          else score-=at(u-i,v-j).contents==="EMPTY"?120:50
        } else if (range(i-a,j-c)===1 && at(e.dx-a,e.dy-c)?.contents==="EMPTY") score+=68
      }
      tryAction("MOVE",d,score)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
