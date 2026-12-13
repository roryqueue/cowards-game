// Occupy the interior mouths of terrain passages. Keep a head-on guard
// still and bring a second Soldier to drive the contact toward the rim.
export const bastionSource = `
const compass = {LEFT:[-1,0],RIGHT:[1,0],UP:[0,-1],DOWN:[0,1]}
const steps = Object.entries(compass)
const distance = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
const offset = (p,[u,v],k=1) => ({x:p.x+u*k,y:p.y+v*k})
const dot = ([u,v],[i,j]) => u*i+v*j
const ring = (p,b) => Math.min(p.x-b.minX,b.maxX-p.x,p.y-b.minY,b.maxY-p.y)
const rear = s => offset(s.position,compass[s.facing],-1)
const active = s => s.status==="ACTIVE"
export default {
  selectActivations(input) {
    const b=input.board.bounds, closing=input.roundNumber===4
    const terrain=input.board.terrainStones
    const occupied=terrain.concat(input.board.soldiers.filter(s=>s.position).map(s=>s.position))
    const vacant = p => !occupied.some(q=>!distance(p,q))
    const enemies=input.enemySoldiers.filter(active)
    const posts=[]
    // Prefer stone cover on the interior side of a passage. Leave isolated
    // pockets and posts that will disappear at the contraction unassigned.
    for (let x=b.minX+1;x<b.maxX;x++) for (let y=b.minY+1;y<b.maxY;y++) {
      const p={x,y}
      if (!vacant(p)) continue
      const cover=terrain.filter(t=>distance(p,t)===1).length
      if (cover>=3) continue
      const intercept=enemies.some(e=>distance(e.position,p)===1 && ring(e.position,b)<ring(p,b))
      const capture=enemies.some(e=>!distance(rear(e),p))
      posts.push({p,value:14*ring(p,b)+10*cover+(intercept?16:0)+(capture?40:0)})
    }
    const bids=[]
    for (const s of input.mySoldiers.filter(active)) {
      const p=s.position, depth=ring(p,b)
      const contacts=enemies.filter(e=>distance(e.position,p)===1)
      const hit=enemies.some(e=>distance(rear(e),p)===1 && vacant(rear(e)) && ring(rear(e),b)>=0)
      const prior=compass[s.lastSuccessfulMoveDirection] || [0,0]
      const shove=steps.some(([,d])=>dot(d,prior)>=0 && vacant(offset(p,d,2)) &&
        contacts.some(e=>!distance(offset(p,d),e.position) && !dot(d,compass[e.facing])))
      if (depth && contacts.length && !hit && !shove) continue
      const urgent=depth===0 ? (closing?400:105) : 0
      const priority=urgent+(hit?260:0)+(shove?170:0)-6*depth
      bids.push({s,priority})
    }
    const activationOrders=[]
    for (const {s} of bids.sort((a,b)=>b.priority-a.priority).slice(0,input.activationCount)) {
      const worth=t=>t.value-5*distance(t.p,s.position)
      const goal=posts.sort((a,b)=>worth(b)-worth(a)).shift()?.p || s.position
      activationOrders.push({soldierId:s.id,objective:{b,goal,closing}})
    }
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const {b,goal,closing}=input.objective
    const p=input.self.position, prior=compass[input.self.lastSuccessfulMoveDirection] || [0,0]
    const cells=input.awarenessGrid.cells
    const cell=q=>cells.find(c=>c.absoluteX===q.x && c.absoluteY===q.y)
    const enemy=c=>c.contents==="ENEMY_ACTIVE"
    const foes=cells.filter(enemy).map(c=>({position:{x:c.absoluteX,y:c.absoluteY},facing:c.facing}))
    const allies=cells.filter(c=>c.contents==="FRIENDLY_ACTIVE").map(c=>({position:{x:c.absoluteX,y:c.absoluteY},facing:c.facing}))
    const value=q=>13*ring(q,b)-6*distance(q,goal)-(ring(q,b)===0?(closing?260:65):0)
    let best=-Infinity, action={type:"TURN",direction:input.self.facing}
    const offer=(n,type,direction)=>{if(n>best){best=n;action={type,direction}}}
    for (const [d,v] of steps) {
      const q=offset(p,v), back=offset(p,v,-1), front=cell(q)
      if (!enemy(cell(back))) {
        const open=cell(back).contents==="EMPTY"
        const risk=open && foes.some(e=>distance(e.position,back)===1)
        const hold=input.hasAdvancedThisActivation ? 7 : input.cycleIndex+1===input.maxCycles ? -1500 : -95
        const cover=open ? (risk?-150:0) : 16
        offer(value(p)+hold+cover+(enemy(front)?62:0),"TURN",d)
      }
      if (dot(prior,v)<0) continue
      let score=value(q)
      if (enemy(front)) {
        if (dot(compass[front.facing],v)!==0) continue
        const end=offset(q,v)
        if (ring(end,b)<0) score+=600
        else if (cell(end).contents==="EMPTY") {
          score+=150+50*(ring(q,b)-ring(end,b))
          if (ring(end,b)===0 && closing) score+=135
          if (allies.some(s=>!distance(rear(s),end))) score-=440
          if (allies.some(s=>!distance(s.position,offset(end,compass[front.facing],-1)))) score+=430
        } else continue
      } else if (front.contents!=="EMPTY") continue
      for (const e of foes) {
        if (!distance(e.position,q)) continue
        if (!distance(rear(e),q)) score+=420
        else if (distance(e.position,p)===1) score-=240
        else if (distance(e.position,q)===1) {
          // Enter contact front first. A lateral approach leaves us
          // open to an immediate Push, unless a stone blocks the landing.
          if (!distance(e.position,offset(q,v))) score+=dot(v,compass[e.facing])===0?80:30
          else {
            const landing={x:2*q.x-e.position.x,y:2*q.y-e.position.y}
            score-=cell(landing).contents==="EMPTY" || ring(landing,b)<0 ? 105:8
          }
        }
      }
      offer(score,"MOVE",d)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
