// Vice assigns lateral approach lanes, favoring Pushes that drive an
// opponent past a waiting ally or toward the next contraction.
export const viceSource = `
const compass = { RIGHT:[1,0], LEFT:[-1,0], DOWN:[0,1], UP:[0,-1] }
const steps = Object.entries(compass)
const length = (i,j) => Math.abs(i) + Math.abs(j)
const margin = (x,y,b) => Math.min(x-b.minX, b.maxX-x, y-b.minY, b.maxY-y)

export default {
  selectActivations(input) {
    const box=input.board.bounds, last=input.roundNumber===4
    const team=input.mySoldiers.filter(s=>s.status==="ACTIVE")
    const targets=input.enemySoldiers.filter(s=>s.status==="ACTIVE")
    const filled=input.board.terrainStones.concat(
      input.board.soldiers.filter(s=>s.position).map(s=>s.position))
    const occupied=(x,y)=>filled.some(p=>p.x===x && p.y===y)
    const covered=(x,y)=>team.some(s=>s.position.x===x && s.position.y===y)
    const jobs=[]
    for (const e of targets) {
      const {x,y}=e.position, [a,b]=compass[e.facing]
      const engaged=covered(x+a,y+b)
      for (const sign of [1,-1]) {
        const i=b*sign, j=a*sign
        const landing=margin(x+i,y+j,box)
        if (occupied(x+i,y+j) || margin(x-i,y-j,box)<0) continue
        const trap=covered(x+i-a,y+j-b)
        const pressure=(trap?35:0)+(engaged?21:0)+(landing<0?28:landing===0?18:0)
        jobs.push({x:x-i,y:y-j,value:pressure,side:true})
      }
      if (margin(x-a,y-b,box)>=0 && !occupied(x-a,y-b))
        jobs.push({x:x-a,y:y-b,value:engaged?43:19,side:false})
    }
    const bids=[]
    for (const s of team) {
      const {x,y}=s.position
      const depth=margin(x,y,box)
      const contact=targets.some(e=>length(x-e.position.x,y-e.position.y)===1)
      const urgency=depth===0?(last?370:116):depth===1?24:0
      const base=urgency-(contact?84:0)
      const bid=(score,gx,gy)=>bids.push({score:base+score,soldierId:s.id,gx,gy})
      bid(-100,(box.minX+box.maxX)/2,(box.minY+box.maxY)/2)
      for (const job of jobs) {
        const delta=length(x-job.x,y-job.y)
        if (delta && occupied(job.x,job.y)) continue
        const ready=job.side?delta===0:delta===1
        bid(job.value-11*delta+(ready?282:0),job.x,job.y)
      }
    }
    const activationOrders=[]
    for (const {soldierId,gx,gy} of bids.sort((a,b)=>b.score-a.score)) {
      if (activationOrders.length===input.activationCount) break
      if (activationOrders.some(o=>o.soldierId===soldierId)) continue
      if (activationOrders.some(o=>o.objective.gx===gx && o.objective.gy===gy)
          && Number.isInteger(gx)) continue
      activationOrders.push({soldierId,objective:{box,last,gx,gy}})
    }
    return {activationOrders,strategyMemory:{}}
  },

  soldierBrain(input) {
    const {box,last,gx,gy}=input.objective, {x,y}=input.self.position
    const [p,q]=compass[input.self.lastSuccessfulMoveDirection] || [0,0]
    const cells=input.awarenessGrid.cells
    const tile=(i,j)=>cells.find(c=>c.dx===i && c.dy===j)
    const foes=cells.filter(c=>c.contents==="ENEMY_ACTIVE")
    const pals=cells.filter(c=>c.contents==="FRIENDLY_ACTIVE" && (c.dx || c.dy))
    const adjacent=foes.some(e=>length(e.dx,e.dy)===1)
    const value=(i,j)=>{
      const d=margin(x+i,y+j,box)
      return 7*d-10*length(x+i-gx,y+j-gy)-(d===0?(last?240:58):0)
    }
    let action, best=-100000
    const propose=(type,direction,score)=>{
      if (score>best) { best=score; action={type,direction} }
    }
    for (const [dir,[i,j]] of steps) {
      const front=tile(i,j), rear=tile(-i,-j)
      const enemy=front.contents==="ENEMY_ACTIVE"
      const safe=rear.contents!=="EMPTY"
      const urgent=!input.hasAdvancedThisActivation && input.cycleIndex+2>=input.maxCycles
      const wait=input.hasAdvancedThisActivation?0:adjacent && !urgent?-90:-1200
      const threat=foes.some(e=>length(e.dx+i,e.dy+j)===1)
      propose("TURN",dir,value(0,0)+wait+(enemy?67:0)+(safe?10:threat?-210:0)
        -(rear.contents==="ENEMY_ACTIVE"?1500:0))

      if (p*i+q*j<0) continue
      let score=value(i,j)+4
      if (enemy) {
        const [u,v]=compass[front.facing], land=tile(i*2,j*2)
        if (i*u+j*v!==0) continue
        if (land.contents==="WALL") score+=680
        else if (land.contents==="EMPTY") {
          score+=175+26*(margin(x+i,y+j,box)-margin(x+2*i,y+2*j,box))
          if (tile(2*i-u,2*j-v).contents==="FRIENDLY_ACTIVE") score+=475
          for (const pal of pals) {
            const [r,t]=compass[pal.facing]
            if (pal.dx-r===2*i && pal.dy-t===2*j) score-=510
          }
        } else continue
      } else if (front.contents!=="EMPTY") continue

      for (const e of foes) {
        if (e===front) continue
        const u=e.dx-i,v=e.dy-j,[a,b]=compass[e.facing]
        if (u===a && v===b) score+=590
        else if (length(e.dx,e.dy)===1) score-=265
        else if (length(u,v)===1) {
          if (u===i && v===j) score+=a*i+b*j===0?68:12
          else score-=tile(i-u,j-v).contents==="EMPTY"?143:23
        } else if (length(u-a,v-b)===1) score+=34
      }
      propose("MOVE",dir,score)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
