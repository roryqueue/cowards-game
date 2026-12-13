// Form a compact line inside the next contraction. A Soldier can shelter
// a teammate by occupying its rear, then face outward to protect both.
export const havenSource = `
const steps = [["UP",0,-1],["RIGHT",1,0],["DOWN",0,1],["LEFT",-1,0]]
const vector = d => steps.find(s=>s[0]===d)
const dist = (x,y) => Math.abs(x)+Math.abs(y)
const ring = (b,x,y) => Math.min(x-b.minX,y-b.minY,b.maxX-x,b.maxY-y)

// Rate the change in formation from leaving the present square. The same
// calculation runs against the fresh local view on every Cycle.
function evaluate(me, cells, {bounds:b, closing}, advanced, last) {
  const {x,y}=me.position
  const cell=(u,v)=>cells.find(c=>c.u===u && c.v===v)
  const foes=cells.filter(c=>c.team===-1)
  const allies=cells.filter(c=>c.team===1)
  const behind=(c,u,v)=>{
    const [,i,j]=vector(c.facing)
    return c.u-i===u && c.v-j===v
  }
  const place=(u,v)=>{
    const i=x+u, j=y+v, r=ring(b,i,j)
    const center=dist(2*i-b.minX-b.maxX,2*j-b.minY-b.maxY)
    let value=13*r-4*center-(r===0?(closing?200:75):0)
    for(const a of allies) {
      if(behind(a,u,v)) value+=r>0?29:5
      else if(dist(a.u-u,a.v-v)===1) value+=r>0?6:1
    }
    return value
  }
  const origin=place(0,0)
  const prior=vector(me.lastSuccessfulMoveDirection)
  let move=-Infinity, hold=-Infinity, direction=me.facing, face=me.facing
  for(const [d,u,v] of steps) {
    const front=cell(u,v), rear=cell(-u,-v)
    if(rear?.team!==-1) {
      let score=d===me.facing?1:0
      if(front?.team===-1) score+=22
      if(rear || ring(b,x-u,y-v)<0) score+=rear?.team===1 && behind(rear,0,0)?21:10
      else if(foes.some(e=>dist(e.u+u,e.v+v)===1)) score-=140
      if(score>hold) { hold=score; face=d }
    }
    if(ring(b,x+u,y+v)<0 || (prior && prior[1]===-u && prior[2]===-v)) continue
    let score=place(u,v)-origin
    if(front) {
      if(front.team!==-1 || cell(2*u,2*v)) continue
      const [,i,j]=vector(front.facing)
      if(i*u+j*v!==0) continue
      const landing=ring(b,x+2*u,y+2*v)
      if(landing<0) score+=600
      else {
        score+=90+(landing===0?85:0)
        if(cell(2*u-i,2*v-j)?.team===1) score+=370
        if(allies.some(a=>behind(a,2*u,2*v))) score-=430
      }
    }
    for(const e of foes) {
      if(e===front) continue
      if(behind(e,u,v)) { score+=430; continue }
      // An opponent stepping into our vacated square could Backstab us.
      if(dist(e.u,e.v)===1) score-=235
      const du=e.u-u, dv=e.v-v
      if(dist(du,dv)===1) {
        if(du===u && dv===v) score+=13
        else if(!cell(u-du,v-dv)) score-=65
      }
      const [,i,j]=vector(e.facing)
      if(dist(du-i,dv-j)===1 && !cell(e.u-i,e.v-j)) score+=19
    }
    if(score>move) { move=score; direction=d }
  }
  const wait=hold-(advanced?0:last?1000:88)
  const action=move>wait?{type:"MOVE",direction}:{type:"TURN",direction:face}
  return {action, gain:move}
}

export default {
  selectActivations(input) {
    const objective={bounds:input.board.bounds,closing:input.roundNumber===4}
    const tiles=input.board.terrainStones.map(p=>({p,team:0}))
    for(const [group,team] of [[input.mySoldiers,1],[input.enemySoldiers,-1]]) {
      for(const s of group) if(s.position)
        tiles.push({p:s.position,team:s.status==="ACTIVE"?team:0,facing:s.facing})
    }
    const bids=[]
    for(const s of input.mySoldiers) {
      if(s.status!=="ACTIVE") continue
      const {x,y}=s.position
      const cells=tiles.filter(t=>t.p.x!==x || t.p.y!==y)
        .map(t=>({u:t.p.x-x,v:t.p.y-y,team:t.team,facing:t.facing}))
      const {gain}=evaluate(s,cells,objective,false,false)
      if(gain<=0) continue
      const center=dist(2*x-objective.bounds.minX-objective.bounds.maxX,
                        2*y-objective.bounds.minY-objective.bounds.maxY)
      bids.push({rank:gain-center, soldierId:s.id})
    }
    bids.sort((a,b)=>b.rank-a.rank)
    return {activationOrders:bids.slice(0,input.activationCount)
      .map(bid=>({soldierId:bid.soldierId,objective})),strategyMemory:{}}
  },
  soldierBrain(input) {
    const cells=[]
    for(const c of input.awarenessGrid.cells) {
      if((!c.dx && !c.dy) || c.contents==="EMPTY" || c.contents==="WALL") continue
      const team=c.contents==="FRIENDLY_ACTIVE"?1:c.contents==="ENEMY_ACTIVE"?-1:0
      cells.push({u:c.dx,v:c.dy,team,facing:c.facing})
    }
    const {action}=evaluate(input.self,cells,input.objective,
      input.hasAdvancedThisActivation,input.cycleIndex+1>=input.maxCycles)
    return {action,soldierMemory:{}}
  }
}
`.trim()
