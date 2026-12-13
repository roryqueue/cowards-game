// Spend consecutive snake slots on the same contact. The first Soldier
// takes a lane and the next can use the updated board before an enemy acts.
export const tempoSource = `
const dirs = {UP:[0,-1], RIGHT:[1,0], DOWN:[0,1], LEFT:[-1,0]}
const steps = Object.entries(dirs)
const gap = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
const add = (p,u,v) => ({x:p.x+u,y:p.y+v})
const margin = (p,b) => Math.min(p.x-b.minX,b.maxX-p.x,p.y-b.minY,b.maxY-p.y)
const active = s => s.status==="ACTIVE"
export default {
  selectActivations(input) {
    const b=input.board.bounds, last=input.roundNumber===4
    const enemies=input.enemySoldiers.filter(active)
    const taken=input.board.terrainStones.concat(input.board.soldiers.filter(s=>s.position).map(s=>s.position))
    const clear=p=>!taken.some(q=>gap(p,q)===0)
    const bids=[]
    for (const s of input.mySoldiers.filter(active)) {
      const p=s.position, rim=margin(p,b)===0
      const [a,c]=dirs[s.lastSuccessfulMoveDirection] || [0,0]
      const touching=enemies.some(e=>gap(e.position,p)===1)
      for (const e of enemies) {
        const [dx,dy]=dirs[e.facing]
        for (const [,[u,v]] of steps) {
          const lane=add(e.position,u,v), dist=gap(p,lane)
          if (margin(lane,b)<0 || (dist && !clear(lane))) continue
          const side=u*dx+v*dy===0
          const rear=u===-dx && v===-dy
          const strike=rear && dist===1 && a*(lane.x-p.x)+c*(lane.y-p.y)>=0
          const push=!dist && side && a*u+c*v<=0 && clear(add(e.position,-u,-v))
          if (touching && !strike && !push && !rim) continue
          const score=(rim ? (last?255:64) : 0)+(strike?185:push?99:0)
            + (side?13:rear?9:0)+4*margin(lane,b)-9*dist
          bids.push({id:s.id,enemy:e.id,lane,score})
        }
      }
      if (rim) bids.push({id:s.id,lane:{x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2},score:last?170:15})
    }
    const team=[]
    for (let n=0;n<input.activationCount;n++) {
      const follows=n>0 && n%2===(input.hasRoundInitiative?0:1)
      let pick, best=-Infinity
      for (const bid of bids) {
        if (team.some(t=>t.id===bid.id)) continue
        const assist=follows && bid.enemy && team[n-1].enemy===bid.enemy
        const value=bid.score+(assist?29:0)-(team.some(t=>gap(t.lane,bid.lane)===0)?49:0)
        if (value>best) {pick=bid;best=value}
      }
      if (!pick) break
      team.push(pick)
    }
    return {activationOrders:team.map(t=>({soldierId:t.id,objective:{lane:t.lane,b,last}})),strategyMemory:{}}
  },
  soldierBrain(input) {
    const {lane,b,last}=input.objective, p=input.self.position
    const [a,c]=dirs[input.self.lastSuccessfulMoveDirection] || [0,0]
    const grid=input.awarenessGrid.cells
    const at=(u,v)=>grid.find(z=>z.dx===u && z.dy===v)
    const foes=grid.filter(z=>z.contents==="ENEMY_ACTIVE")
    const value=q=>7*margin(q,b)-6*gap(q,lane)-(margin(q,b)===0?(last?195:55):0)
    let best=-Infinity, action={type:"TURN",direction:input.self.facing}
    const offer=(score,type,direction)=>{
      if(score>best){best=score;action={type,direction}}
    }
    for (const [dir,[u,v]] of steps) {
      const front=at(u,v), back=at(-u,-v)
      const contact=front.contents==="ENEMY_ACTIVE"
      if (back.contents!=="ENEMY_ACTIVE") {
        const danger=back.contents==="EMPTY" && foes.some(e=>Math.abs(e.dx+u)+Math.abs(e.dy+v)===1)
        const wait=input.hasAdvancedThisActivation?0:input.cycleIndex+1===input.maxCycles?-1000:-85
        offer(value(p)+wait+(contact?46:0)-(danger?145:0),"TURN",dir)
      }
      if(u*a+v*c<0)continue
      let score=value(add(p,u,v))+11
      if (contact) {
        const [i,j]=dirs[front.facing]
        if (u*i+v*j) continue
        const landing=at(2*u,2*v)
        if (landing.contents==="WALL") score+=500
        else if (landing.contents==="EMPTY") {
          score+=120
          if(at(2*u-i,2*v-j).contents==="FRIENDLY_ACTIVE")score+=255
          if(grid.some(z=>z.contents==="FRIENDLY_ACTIVE" && z.dx-dirs[z.facing][0]===2*u && z.dy-dirs[z.facing][1]===2*v))score-=300
        } else continue
      } else if (front.contents!=="EMPTY") continue
      for (const e of foes) {
        if(e===front)continue
        const [i,j]=dirs[e.facing], x=e.dx-u,y=e.dy-v
        if(x===i && y===j)score+=330
        else if(Math.abs(e.dx)+Math.abs(e.dy)===1)score-=172
        else if(Math.abs(x)+Math.abs(y)===1) {
          if(x===u && y===v)score+=i*u+j*v===0?86:28
          else score-=at(u-x,v-y).contents==="EMPTY"?88:13
        } else if (Math.abs(x-i)+Math.abs(y-j)===1 && at(e.dx-i,e.dy-j)?.contents==="EMPTY") score+=39
      }
      offer(score,"MOVE",dir)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
