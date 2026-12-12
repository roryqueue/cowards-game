// Rehearse the opening Action before assigning an Activation. Leave
// protected pairs intact and avoid pushing a pursuer behind a teammate.
export const wardenSource = `
const dirs = {UP:[0,-1],DOWN:[0,1],LEFT:[-1,0],RIGHT:[1,0]}
const delta = (x,y) => Math.abs(x)+Math.abs(y)
const depth = (x,y,b) => Math.min(x-b.minX,b.maxX-x,y-b.minY,b.maxY-y)
const rear = (p,x,y) => p.x-dirs[p.f][0]===x && p.y-dirs[p.f][1]===y
function plan(self,board,{b,last},advanced,final) {
  const {x,y} = self.position
  const at = (i,j) => board.find(p=>p.x===i && p.y===j)
  const foes = board.filter(p=>p.foe)
  const friends = board.filter(p=>p.friend && (p.x!==x || p.y!==y))
  const value = (i,j) => {
    const d = depth(i,j,b)
    return 7*d - 2*delta(2*i-b.minX-b.maxX,2*j-b.minY-b.maxY) -
      (d===0 ? (last ? 180 : 42) : 0)
  }
  let best = {score:-10000,action:{type:"TURN",direction:self.facing}}
  const offer = (score,type,direction) => {
    if (score>best.score) best={score,action:{type,direction}}
  }
  for (const [dir,[u,v]] of Object.entries(dirs)) {
    const i=x+u, j=y+v
    const front=at(i,j), back=at(x-u,y-v)
    if (!back?.foe) {
      const risk = foes.some(p=>delta(p.x-x+u,p.y-y+v)===1)
      const guard = back?.friend && rear(back,x,y) ? 24 :
        back || depth(x-u,y-v,b)<0 ? 12 : risk ? -155 : 0
      const wait = advanced ? 2 : final ? -1000 : -42
      offer(guard+wait+(front?.foe ? 26 : 0),"TURN",dir)
    }
    const prior=dirs[self.lastSuccessfulMoveDirection]
    if (depth(i,j,b)<0 || (prior && u*prior[0]+v*prior[1]<0)) continue
    let score=value(i,j)-value(x,y)
    if (front) {
      if (!front.foe) continue
      const [a,c]=dirs[front.f]
      if (a*u+c*v!==0 || at(i+u,j+v)) continue
      if (depth(i+u,j+v,b)<0) score+=290
      else {
        const loseAlly=friends.some(p=>rear(p,i+u,j+v))
        const takeFoe=friends.some(p=>rear({x:i+u,y:j+v,f:front.f},p.x,p.y))
        score+=47+15*(depth(i,j,b)-depth(i+u,j+v,b))+(takeFoe?225:0)-(loseAlly?250:0)
      }
    }
    for (const p of foes) {
      if (p===front) continue
      if (rear(p,i,j)) score+=270
      else if (delta(p.x-x,p.y-y)===1) score-=175
      else if (delta(p.x-i,p.y-j)===1) {
        // A Soldier directly ahead cannot Push us sideways.
        score+=(p.x===i+u && p.y===j+v) ? 13 : -9
      }
    }
    if (friends.some(p=>rear(p,i,j))) score+=15
    offer(score,"MOVE",dir)
  }
  return best
}
export default {
  selectActivations(input) {
    const b=input.board.bounds
    const last=input.roundNumber===4
    const board=input.board.terrainStones.concat(input.board.soldiers.filter(s=>s.position).map(s=>({
      ...s.position,f:s.facing,
      friend:s.status==="ACTIVE" && input.mySoldiers.some(a=>a.id===s.id),
      foe:s.status==="ACTIVE" && input.enemySoldiers.some(a=>a.id===s.id)
    })))
    const bids=[]
    for (const s of input.mySoldiers.filter(s=>s.status==="ACTIVE")) {
      const {x,y}=s.position
      const objective={b,last}
      const choice=plan(s,board,objective,false,false)
      const rim=depth(x,y,b)===0
      const paired=board.some(p=>p.friend && rear(p,x,y) && rear({...s.position,f:s.facing},p.x,p.y))
      if (!rim && (choice.action.type==="TURN" || (paired && choice.score<35))) continue
      const rank=choice.score+(rim ? (last?145:35):0)
        -delta(2*x-b.minX-b.maxX,2*y-b.minY-b.maxY)
      bids.push({rank,order:{soldierId:s.id,objective}})
    }
    const activationOrders=bids.sort((a,b)=>b.rank-a.rank).slice(0,input.activationCount).map(t=>t.order)
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain(input) {
    const board=input.awarenessGrid.cells.filter(c=>c.contents!=="EMPTY" && c.contents!=="WALL")
      .map(c=>({x:c.absoluteX,y:c.absoluteY,f:c.facing,
        friend:c.contents==="FRIENDLY_ACTIVE",foe:c.contents==="ENEMY_ACTIVE"}))
    const {action}=plan(input.self,board,input.objective,input.hasAdvancedThisActivation,
      input.cycleIndex+1===input.maxCycles)
    return {action,soldierMemory:{}}
  }
}
`.trim()
